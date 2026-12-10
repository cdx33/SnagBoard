import { z } from "zod";
import { formatDate } from "@/lib/format";
import { PROJECT_NAME_MAX, projectNameSchema } from "@/lib/import/schemas";

/** SPEC §10.1 "Duplicate project": what to carry over. */
export const duplicateOptionsSchema = z.object({
  /** Issues, replies and their history. */
  issues: z.boolean(),
  /** Build shots (and their overlay alignment). */
  buildShots: z.boolean(),
  /** Reviews, rounds, features and journey marks. */
  progress: z.boolean(),
});
export type DuplicateOptions = z.infer<typeof duplicateOptionsSchema>;

export const DEFAULT_DUPLICATE_OPTIONS: DuplicateOptions = { issues: true, buildShots: true, progress: true };

/** Build-side issues sit on a build shot, so issues need build shots. */
export const BUILD_SHOTS_NEEDED = "Build shots are needed to keep issues: build-side issues sit on them.";

export const duplicateBodySchema = z
  .object({ name: projectNameSchema, options: duplicateOptionsSchema })
  .refine((b) => !b.options.issues || b.options.buildShots, { message: BUILD_SHOTS_NEEDED, path: ["options", "buildShots"] });
export type DuplicateBody = z.infer<typeof duplicateBodySchema>;

/** Default name offered by the dialog: "<name> (copy)", kept within the name limit. */
export function defaultCopyName(name: string): string {
  const suffix = " (copy)";
  const base = name.trim();
  return base.length + suffix.length <= PROJECT_NAME_MAX ? `${base}${suffix}` : `${base.slice(0, PROJECT_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
}

/** Answer of both duplicate endpoints. `done` = the copy is ready to open. */
export interface DuplicateStatus {
  projectId: string;
  slug: string;
  name: string;
  done: boolean;
  copied: number;
  total: number;
  /** Source files that no longer existed (skipped). */
  missing: number;
}

/** The dashboard marker (SPEC §10.1). */
export function copyMarkerText(from: { name: string; at: string }): string {
  return `Copy of ${from.name} · ${formatDate(from.at)}`;
}
