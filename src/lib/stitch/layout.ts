import { LIMITS } from "@shared/constants";

/** Stitch geometry (SPEC §6.1 Stitch): pure, used by the preview, the canvas render, the server check and tests. */

export interface StitchGeometry {
  width: number;
  parts: readonly { width: number; height: number }[];
  seams: readonly { overlap: number }[];
  bands: { top: number; bottom: number };
  keepSticky: boolean;
}

export interface StitchSegment {
  /** Part index. */
  part: number;
  /** First row taken from the part (stitched px, i.e. the part scaled to the stitched width). */
  srcY: number;
  height: number;
  /** Where it goes in the stitched image. */
  dstY: number;
}

/** A part's height once scaled to the stitched width. */
export function scaledHeight(part: { width: number; height: number }, width: number): number {
  return Math.max(1, Math.round((part.height * width) / part.width));
}

/** Bands that apply: the detected ones with Keep sticky bars on, none with it off. */
export function activeBands(g: Pick<StitchGeometry, "bands" | "keepSticky">): { top: number; bottom: number } {
  return g.keepSticky ? g.bands : { top: 0, bottom: 0 };
}

/** Largest overlap seam `i` (between parts i and i+1) may have: every segment keeps at least one row. */
export function maxOverlap(g: StitchGeometry, i: number): number {
  const { top, bottom } = activeBands(g);
  const a = scaledHeight(g.parts[i]!, g.width);
  const b = scaledHeight(g.parts[i + 1]!, g.width);
  return Math.max(0, Math.min(a, b) - top - bottom - 1);
}

export function clampOverlap(g: StitchGeometry, i: number, overlap: number): number {
  return Math.min(maxOverlap(g, i), Math.max(0, Math.round(overlap)));
}

/**
 * Segments of the stitched image. Part 1 keeps its top band, the last part its bottom band; every other band is
 * cut; each lower part starts below its top band plus the seam's overlap.
 */
export function stitchLayout(g: StitchGeometry): { segments: StitchSegment[]; height: number } {
  const { top, bottom } = activeBands(g);
  const last = g.parts.length - 1;
  const segments: StitchSegment[] = [];
  let dstY = 0;
  g.parts.forEach((part, i) => {
    const h = scaledHeight(part, g.width);
    const srcY = i === 0 ? 0 : Math.min(h - 1, top + clampOverlap(g, i - 1, g.seams[i - 1]?.overlap ?? 0));
    const end = i === last ? h : Math.max(srcY + 1, h - bottom);
    segments.push({ part: i, srcY, height: end - srcY, dstY });
    dstY += end - srcY;
  });
  return { segments, height: dstY };
}

/** Seam positions in the stitched image (the top of each lower part's segment). */
export function seamPositions(g: StitchGeometry): number[] {
  return stitchLayout(g).segments.slice(1).map((s) => s.dstY);
}

/** Moves seam `i` by `delta` px of the lower part: down (+) shows more of it (less overlap), up (−) less. */
export function adjustSeam<G extends StitchGeometry>(g: G, i: number, delta: number): G {
  const seams = g.seams.map((s, j) => (j === i ? { ...s, overlap: clampOverlap(g, i, s.overlap - delta) } : s));
  return { ...g, seams };
}

export function tooTall(height: number): boolean {
  return height > LIMITS.stitchMaxHeight;
}
