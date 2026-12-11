import { z } from "zod";
import { LIMITS } from "@shared/constants";

/**
 * Stitched build shot (SPEC §6.1 Stitch, B18). All px are in the stitched image's coordinate system: every part
 * scaled to `width` (the first part's width).
 */

const px = z.number().int().min(0).max(LIMITS.stitchMaxHeight * 4);
const size = z.number().int().positive().max(LIMITS.stitchMaxHeight * 4);

export const stitchPartSchema = z.object({ url: z.url().max(1000), width: size, height: size });
export const stitchSeamSchema = z.object({
  /** Rows of the lower part's content that repeat the upper part's content (stitched px). */
  overlap: px,
  /** The overlap the browser detected (before any manual change). */
  auto: px,
  /** 0..1; below `LOW_CONFIDENCE` the seam is flagged "Check this seam". */
  confidence: z.number().min(0).max(1),
});

export const stitchSchema = z
  .object({
    v: z.literal(1),
    width: size,
    parts: z.array(stitchPartSchema).min(LIMITS.stitchMinParts).max(LIMITS.stitchMaxParts),
    seams: z.array(stitchSeamSchema),
    /** Detected fixed bands (status bar / sticky header at the top, tab bar / sticky CTA at the bottom). */
    bands: z.object({ top: px, bottom: px }),
    /** On: top band only on the first part, bottom band only on the last. Off: parts joined by overlap only. */
    keepSticky: z.boolean(),
  })
  .refine((s) => s.seams.length === s.parts.length - 1, { message: "One seam per pair of screenshots.", path: ["seams"] });

export type StitchPart = z.infer<typeof stitchPartSchema>;
export type StitchSeam = z.infer<typeof stitchSeamSchema>;
export type BuildShotStitch = z.infer<typeof stitchSchema>;

/** Seams below this confidence are highlighted in the preview. */
export const LOW_CONFIDENCE = 0.5;
