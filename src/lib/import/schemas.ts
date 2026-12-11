import { z } from "zod";
import { compareStoresSchema, storeKeySchema } from "@shared/venn";
import { DEFAULT_PLATFORMS, PLATFORMS, VARIANT_KINDS } from "@shared/constants";
import { figmaNodeIdSchema, screenKeySchema } from "@shared/package-schema";
import { designContextSchema } from "@shared/design-context";

/**
 * Import API contracts (SPEC §10), shared by the wizard (browser) and the route handlers.
 * The client sends what comes from the package; the server owns ordering/variants via the stored plan.
 */

export const PROJECT_NAME_MAX = 120;
export const CATEGORY_NAME_MAX = 80;

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a project name.")
  .max(PROJECT_NAME_MAX, `Keep the name under ${PROJECT_NAME_MAX} characters.`);

/** SPEC §5 platforms setting: one or both, each once. */
export const platformsSchema = z
  .array(z.enum(PLATFORMS))
  .min(1, "Choose at least one platform.")
  .refine((l) => new Set(l).size === l.length, "Each platform once.")
  .transform((l) => PLATFORMS.filter((p) => l.includes(p)));

export const planScreenSchema = z.object({
  key: screenKeySchema,
  categoryKey: z.string().min(1),
  position: z.number().int().positive(),
  variantGroupKey: z.string().min(1).nullable(),
  variantKind: z.enum(VARIANT_KINDS).nullable(),
});
export type PlanScreen = z.infer<typeof planScreenSchema>;

/** Stored on `projects.importPlan` while importing: the final screen list after all choices. */
export const importPlanSchema = z.object({ screens: z.array(planScreenSchema).min(1) });
export type ImportPlan = z.infer<typeof importPlanSchema>;

export const planCategorySchema = z.object({
  key: z.string().min(1),
  name: z.string().trim().min(1, "Category names can't be empty.").max(CATEGORY_NAME_MAX),
  position: z.number().int().positive(),
});
export type PlanCategory = z.infer<typeof planCategorySchema>;

export const createProjectBodySchema = z
  .object({
    name: projectNameSchema,
    packageId: z.string().regex(/^pkg_[A-Za-z0-9]+$/),
    packageVersion: z.number().int().positive(),
    source: z.object({
      figmaFileKey: z.string().min(1),
      figmaFileName: z.string(),
      rootNodeId: figmaNodeIdSchema,
      figmaUrl: z.url(),
    }),
    device: z.object({ width: z.number().positive(), viewportHeight: z.number().positive() }),
    categories: z.array(planCategorySchema).min(1),
    screens: z.array(planScreenSchema).min(1, "Choose at least one screen to import."),
    platforms: platformsSchema.default([...DEFAULT_PLATFORMS]),
  })
  .superRefine((body, ctx) => {
    const categoryKeys = new Set(body.categories.map((c) => c.key));
    if (categoryKeys.size !== body.categories.length) ctx.addIssue({ code: "custom", message: "Duplicate category key.", path: ["categories"] });
    const keys = new Set<string>();
    body.screens.forEach((s, i) => {
      if (keys.has(s.key)) ctx.addIssue({ code: "custom", message: `Screen ${s.key} is listed twice.`, path: ["screens", i] });
      keys.add(s.key);
      if (!categoryKeys.has(s.categoryKey)) ctx.addIssue({ code: "custom", message: `Screen ${s.key} has an unknown category.`, path: ["screens", i] });
    });
  });
export type CreateProjectBody = z.infer<typeof createProjectBodySchema>;

export interface CreateProjectResult {
  projectId: string;
  slug: string;
  /** True when an unfinished import of the same package already existed and is being continued. */
  resumed: boolean;
  plan: ImportPlan;
  registeredKeys: string[];
}

export interface ImportState {
  project: { id: string; slug: string; name: string; packageId: string; status: "importing" | "ready" | "archived" };
  plan: ImportPlan | null;
  registeredKeys: string[];
}

export interface PackageLookup {
  importing: { id: string; slug: string; name: string } | null;
  ready: { id: string; slug: string; name: string } | null;
}

// ---------- Storage paths ----------

export const FILE_KINDS = ["screens", "thumbs", "annotations"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const FILE_CONTENT_TYPES: Record<FileKind, string[]> = {
  screens: ["image/webp", "image/png"],
  thumbs: ["image/webp"],
  annotations: ["application/json"],
};

export const FILE_MAX_BYTES: Record<FileKind, number> = {
  screens: 50 * 1024 * 1024,
  thumbs: 2 * 1024 * 1024,
  annotations: 10 * 1024 * 1024,
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Import paths are `<kind>/<key>.<ext>`; Refresh design data (SPEC §10) adds a revision: `<kind>/<key>.r<ms>.<ext>`. */
const projectFilePattern = new RegExp(
  `^projects/(${UUID})/(screens/\\d+-\\d+(\\.r\\d{10,16})?\\.(?:webp|png)|thumbs/\\d+-\\d+(\\.r\\d{10,16})?\\.webp|annotations/\\d+-\\d+(\\.r\\d{10,16})?\\.json)$`,
);

export function projectFilePrefix(projectId: string): string {
  return `projects/${projectId}/`;
}

/** `projects/<id>/<kind>/<key>.<ext>` — same layout as inside the package. */
export function projectFilePath(projectId: string, packagePath: string): string {
  return `${projectFilePrefix(projectId)}${packagePath}`;
}

/** Parses an upload pathname; null when it is not a project file path we accept. */
export function parseProjectFilePath(pathname: string): { projectId: string; kind: FileKind; refresh: boolean } | null {
  const m = projectFilePattern.exec(pathname);
  if (!m) return null;
  return { projectId: m[1]!, kind: m[2]!.split("/")[0] as FileKind, refresh: Boolean(m[3] ?? m[4] ?? m[5]) };
}

/** Refresh design data upload path: `<kind>/<key>.<ext>` of the package → `projects/<id>/<kind>/<key>.r<ms>.<ext>`. */
export function refreshFilePath(projectId: string, packagePath: string, stamp: number): string {
  return projectFilePath(projectId, packagePath.replace(/(\.[a-z]+)$/, `.r${stamp}$1`));
}

/** Upload-URL request payload (`clientPayload`) for import files. */
export const uploadClientPayloadSchema = z.object({ projectId: z.uuid() });

// ---------- Register screens ----------

export const registerScreenSchema = z.object({
  key: screenKeySchema,
  figmaNodeId: figmaNodeIdSchema,
  figmaName: z.string().max(500),
  displayName: z.string().min(1).max(500),
  stateLabel: z.string().max(500).nullable(),
  frameW: z.number().positive(),
  frameH: z.number().positive(),
  imageUrl: z.url(),
  imageW: z.number().int().positive(),
  imageH: z.number().int().positive(),
  imageScale: z.number().positive(),
  thumbUrl: z.url(),
  thumbW: z.number().int().positive(),
  thumbH: z.number().int().positive(),
  annotationsUrl: z.url(),
  /** B15: the annotations' design notes (null/absent = none). */
  designContext: designContextSchema.nullable().optional(),
  /** B17: the manifest's 16-hex dHash (Mark as duplicate suggestions); absent from older clients. */
  imageHash: z.string().regex(/^[0-9a-f]{16}$/).nullable().optional(),
});
export type RegisterScreen = z.infer<typeof registerScreenSchema>;

export const registerScreensBodySchema = z
  .object({ screens: z.array(registerScreenSchema).min(1).max(500) })
  .superRefine((body, ctx) => {
    const keys = new Set<string>();
    body.screens.forEach((s, i) => {
      if (keys.has(s.key)) ctx.addIssue({ code: "custom", message: `Screen ${s.key} is listed twice.`, path: ["screens", i] });
      keys.add(s.key);
    });
  });

// ---------- Project management ----------

export const updateProjectBodySchema = z
  .object({
    version: z.number().int().positive(),
    name: projectNameSchema.optional(),
    archived: z.boolean().optional(),
    platforms: platformsSchema.optional(),
    /** B19: the Venn store key for UAT; null clears it. */
    vennStoreKey: storeKeySchema.nullable().optional(),
    /** B19: comparison store keys (≤ 10). */
    vennCompareStores: compareStoresSchema.optional(),
  })
  .refine(
    (b) => b.name !== undefined || b.archived !== undefined || b.platforms !== undefined || b.vennStoreKey !== undefined || b.vennCompareStores !== undefined,
    "Nothing to change.",
  );

export const deleteProjectBodySchema = z.object({ confirmName: z.string() });
