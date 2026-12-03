import { z } from "zod";
import { ISSUE_SHAPES, ISSUE_SOURCES, ISSUE_STATUSES, ISSUE_TARGETS, SEVERITIES } from "./constants";

/**
 * Machine-readable export — `snag-export@1` (SPEC §9).
 * TODO(B07): complete screens/issues/counts fields when export.json is built.
 */
export const EXPORT_FORMAT = "snag-export@1";

export const exportIssueSchema = z.object({
  number: z.number().int().positive(),
  screenKey: z.string(),
  target: z.enum(ISSUE_TARGETS),
  shape: z.enum(ISSUE_SHAPES),
  severity: z.enum(SEVERITIES),
  status: z.enum(ISSUE_STATUSES),
  source: z.enum(ISSUE_SOURCES),
  elementName: z.string(),
  body: z.string(),
});

export const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  exportedAt: z.iso.datetime(),
  project: z.object({ slug: z.string(), name: z.string(), currentRound: z.number().int().positive() }),
  categories: z.array(z.object({ key: z.string(), name: z.string() })),
  screens: z.array(z.object({ key: z.string(), displayName: z.string() })),
  issues: z.array(exportIssueSchema),
});

export type SnagExport = z.infer<typeof exportSchema>;
