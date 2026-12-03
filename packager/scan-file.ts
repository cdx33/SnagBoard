/**
 * The scan file written by `package:scan` and read by `package:build` (docs/PACKAGER.md).
 * Same shape as the manifest's screens/categories/excluded, without images. People may edit it
 * (include, category names, order); build treats it as the truth.
 */
import { z } from "zod";
import { categorySchema, figmaNodeIdSchema, screenKeySchema } from "@shared/package-schema";

export const SCAN_FORMAT = "snagpkg-scan";

export class ScanFileError extends Error {}

export const scanScreenSchema = z.object({
  key: screenKeySchema,
  figmaNodeId: figmaNodeIdSchema,
  figmaName: z.string(),
  displayName: z.string().trim().min(1),
  stateLabel: z.string().nullable(),
  categoryKey: z.string().min(1),
  order: z.number().positive(),
  include: z.boolean(),
  includeReason: z.string().nullable().default(null),
  kind: z.enum(["phone", "full", "other"]),
  frame: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }),
});

export const scanFileSchema = z
  .object({
    format: z.literal(SCAN_FORMAT),
    version: z.literal(1),
    createdAt: z.iso.datetime({ offset: true }),
    source: z.object({
      figmaFileKey: z.string().min(1),
      figmaFileName: z.string(),
      rootNodeId: figmaNodeIdSchema,
      rootNodeName: z.string(),
      rootNodeType: z.enum(["CANVAS", "SECTION", "FRAME"]),
      figmaUrl: z.url(),
      lastModified: z.string(),
      version: z.string(),
    }),
    options: z.object({
      includeArchive: z.boolean(),
      exclude: z.array(z.string()),
      labelFrame: z.string(),
      deviceWidth: z.number().positive().nullable(),
    }),
    device: z.object({ width: z.number().positive(), viewportHeight: z.number().positive() }),
    categories: z.array(categorySchema.extend({ order: z.number().positive() })).min(1),
    screens: z.array(scanScreenSchema).min(1),
    excluded: z.array(z.object({ figmaNodeId: z.string(), figmaName: z.string(), reason: z.string() })),
    warnings: z.array(z.string()),
  })
  .superRefine((scan, ctx) => {
    const categories = new Set(scan.categories.map((c) => c.key));
    const keys = new Set<string>();
    const names = new Map<string, string>();
    scan.screens.forEach((s, i) => {
      if (keys.has(s.key)) ctx.addIssue({ code: "custom", message: `Screen ${s.key} is listed twice`, path: ["screens", i, "key"] });
      keys.add(s.key);
      if (!categories.has(s.categoryKey))
        ctx.addIssue({ code: "custom", message: `Screen ${s.key} uses unknown category "${s.categoryKey}"`, path: ["screens", i, "categoryKey"] });
      if (s.include) {
        const other = names.get(s.displayName.trim());
        if (other)
          ctx.addIssue({
            code: "custom",
            message: `Display name "${s.displayName}" is used by ${other} and ${s.key} — names must be unique`,
            path: ["screens", i, "displayName"],
          });
        names.set(s.displayName.trim(), s.key);
      }
    });
    if (!scan.screens.some((s) => s.include))
      ctx.addIssue({ code: "custom", message: "No screen has \"include\": true", path: ["screens"] });
  });

export type ScanFile = z.infer<typeof scanFileSchema>;
export type ScanScreen = z.infer<typeof scanScreenSchema>;

/** Parse a scan file; throws one readable message listing every problem. */
export function parseScanFile(json: unknown, fileName = "scan file"): ScanFile {
  const result = scanFileSchema.safeParse(json);
  if (result.success) return result.data;
  const lines = result.error.issues.slice(0, 20).map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new ScanFileError(`The ${fileName} is not valid:\n${lines.join("\n")}`);
}

/** Build refuses when the Figma file changed since the scan, unless forced. Returns an error message or null. */
export function freshnessProblem(scannedAt: string, currentLastModified: string, force: boolean): string | null {
  if (scannedAt === currentLastModified || force) return null;
  return [
    "The Figma file changed since the scan.",
    `  Scanned:      ${scannedAt}`,
    `  Figma now:    ${currentLastModified}`,
    "Run package:scan again (recommended), or add --force to build from the old scan.",
  ].join("\n");
}
