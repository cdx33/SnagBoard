import { z } from "zod";
import { overlayTransformSchema } from "@shared/expected-specs";
import { LIMITS, PLATFORMS, type Platform } from "@shared/constants";
import { isProjectSlug } from "@shared/slug";
import { stitchSchema } from "@/lib/stitch/types";

/** Build shot upload contracts (SPEC §6.1, B04): browser → storage (presigned PUT), then metadata to our API. */

export const BUILD_SHOT_TYPES = LIMITS.buildShotTypes;
export type BuildShotType = (typeof BUILD_SHOT_TYPES)[number];

const EXT: Record<BuildShotType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function isBuildShotType(type: string): type is BuildShotType {
  return (BUILD_SHOT_TYPES as readonly string[]).includes(type);
}

/** `projects/<projectId>/build/<screenKey>-<platform>-<timestamp>.<ext>` (B09; older shots have no platform part). */
export function buildShotPath(projectId: string, screenKey: string, platform: Platform, type: BuildShotType, now = Date.now()): string {
  return `projects/${projectId}/build/${screenKey}-${platform}-${now}.${EXT[type]}`;
}

/** A stitched shot's part n (1..6), B18: `…/build/<screenKey>-<platform>-<timestamp>-p<n>.<ext>` (same timestamp as the shot). */
export function buildShotPartPath(projectId: string, screenKey: string, platform: Platform, type: BuildShotType, now: number, n: number): string {
  return `projects/${projectId}/build/${screenKey}-${platform}-${now}-p${n}.${EXT[type]}`;
}

export function buildShotPrefix(projectId: string): string {
  return `projects/${projectId}/build/`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const buildPathPattern = new RegExp(`^projects/(${UUID})/build/(\\d+-\\d+)-(${PLATFORMS.join("|")})-(\\d{10,16})(?:-p[1-${LIMITS.stitchMaxParts}])?\\.(png|jpg|webp)$`);

/** Parses an upload pathname (a build shot or a stitched shot's part); null when it is not one. */
export function parseBuildShotPath(pathname: string): { projectId: string; screenKey: string; platform: Platform } | null {
  const m = buildPathPattern.exec(pathname);
  return m ? { projectId: m[1]!, screenKey: m[2]!, platform: m[3] as Platform } : null;
}

/** Upload-URL `clientPayload` for build shots: the slug is the access key for link holders. */
export const buildShotClientPayloadSchema = z.object({
  slug: z.string().refine(isProjectSlug, "Unknown project."),
});

export const MAX_BUILD_SHOT_SIDE = 20_000;

export const addBuildShotBodySchema = z.object({
  url: z.url(),
  width: z.number().int().positive().max(MAX_BUILD_SHOT_SIDE),
  height: z.number().int().positive().max(MAX_BUILD_SHOT_SIDE),
  /** Optional when the project checks one platform. */
  platform: z.enum(PLATFORMS).optional(),
  /** B18: set when the image was stitched from 2–6 screenshots (SPEC §6.1 Stitch). */
  stitch: stitchSchema.optional(),
});
export type AddBuildShotBody = z.infer<typeof addBuildShotBodySchema>;

/** Overlay Align (SPEC §6.1): `null` resets to "not aligned". */
export const patchBuildShotBodySchema = z.object({ overlay: overlayTransformSchema.nullable() }).strict();
export type PatchBuildShotBody = z.infer<typeof patchBuildShotBodySchema>;

export const setReviewedBodySchema = z.object({ reviewed: z.boolean(), platform: z.enum(PLATFORMS).optional() });

