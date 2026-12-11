import { z } from "zod";
import { designContextSchema } from "@shared/design-context";
import { PLATFORMS } from "@shared/constants";
import { importRowSchema } from "@shared/catalogue-import";
import { FEATURE_KINDS, FEATURE_LIMITS, FEATURE_STATUSES, catalogueFieldsSchema } from "@shared/features";
import { screenKeySchema } from "@shared/package-schema";

/** Request contracts for the catalogue and project features APIs (SPEC §8.1–§8.3, §10). */

const featureId = z.uuid("Unknown feature.");
const version = z.number().int().positive();
const platform = z.enum(PLATFORMS);

/** New catalogue feature: only the name is required. */
export const createCatalogueBodySchema = catalogueFieldsSchema.extend({
  kind: z.enum(FEATURE_KINDS).default("feature"),
  vendor: catalogueFieldsSchema.shape.vendor.default(null),
  matchRules: catalogueFieldsSchema.shape.matchRules.default([]),
  statesToCheck: catalogueFieldsSchema.shape.statesToCheck.default([]),
  notes: catalogueFieldsSchema.shape.notes.default(null),
  active: z.boolean().default(true),
});

/** Edit (versioned) or "Map to existing feature" (`addRule`: adds an exact component name as a rule, no version). */
export const patchCatalogueBodySchema = z.union([
  z.object({ addRule: z.string().trim().min(1).max(FEATURE_LIMITS.rule.max) }).strict(),
  z.object({ addState: z.string().trim().min(1).max(FEATURE_LIMITS.state.max) }).strict(),
  catalogueFieldsSchema
    .partial()
    .extend({ version })
    .strict()
    .refine((v) => Object.keys(v).length > 1, "Nothing to change."),
]);

export const catalogueImportBodySchema = z.object({
  rows: z.array(importRowSchema).max(FEATURE_LIMITS.importRows),
  skipped: z.array(z.object({ row: z.number().int().positive(), name: z.string().max(200), reason: z.string().max(200) })).max(FEATURE_LIMITS.importRows),
  /** true = only return the plan (preview counts). */
  dryRun: z.boolean().default(false),
});

export const ignoredNameBodySchema = z.object({ name: z.string().trim().min(1).max(200) });

export const addProjectFeatureBodySchema = z.object({ featureId });

export const patchProjectFeatureBodySchema = z.union([
  z.object({ platform, status: z.enum(FEATURE_STATUSES) }).strict(),
  z.object({ platform, state: z.string().min(1).max(FEATURE_LIMITS.state.max), checked: z.boolean() }).strict(),
  z
    .object({
      version,
      notes: z.string().max(FEATURE_LIMITS.notes.max).nullable().optional(),
      assignee: z.string().max(80).nullable().optional(),
    })
    .strict()
    .refine((v) => v.notes !== undefined || v.assignee !== undefined, "Nothing to change."),
]);
export type PatchProjectFeatureBody = z.infer<typeof patchProjectFeatureBodySchema>;

export const attachOccurrenceBodySchema = z.object({ featureId, screenKey: screenKeySchema });

/** Refresh design data (SPEC §10): uploaded revision files per matching screen key. */
export const refreshDesignBodySchema = z
  .object({
    screens: z
      .array(
        z.object({
          key: screenKeySchema,
          annotationsUrl: z.url(),
          /** B15: the new annotations' design notes; null = none (replaces the stored ones). */
          designContext: designContextSchema.nullable().optional(),
          /** B17: the manifest's image hash (Mark as duplicate suggestions). */
          imageHash: z.string().regex(/^[0-9a-f]{16}$/).nullable().optional(),
          image: z
            .object({
              url: z.url(),
              width: z.number().int().positive(),
              height: z.number().int().positive(),
              scale: z.number().positive(),
              frameW: z.number().positive(),
              frameH: z.number().positive(),
            })
            .optional(),
          thumb: z.object({ url: z.url(), width: z.number().int().positive(), height: z.number().int().positive() }).optional(),
        }),
      )
      .min(1)
      .max(1000),
  })
  .superRefine((body, ctx) => {
    const keys = new Set<string>();
    body.screens.forEach((s, i) => {
      if (keys.has(s.key)) ctx.addIssue({ code: "custom", message: `Screen ${s.key} is listed twice.`, path: ["screens", i] });
      keys.add(s.key);
    });
  });
export type RefreshDesignBody = z.infer<typeof refreshDesignBodySchema>;
