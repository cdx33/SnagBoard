import { LIMITS } from "@shared/constants";

/**
 * SPEC §6.1: warn (don't block) when a build shot's aspect ratio differs from the design's by more
 * than 15 %. Ratios are height / width; the difference is relative to the design's ratio.
 */
export function aspectDifference(design: { width: number; height: number }, shot: { width: number; height: number }): number {
  const d = design.height / design.width;
  const s = shot.height / shot.width;
  return Math.abs(s - d) / d;
}

export function hasAspectWarning(design: { width: number; height: number }, shot: { width: number; height: number }): boolean {
  return aspectDifference(design, shot) > LIMITS.aspectWarnRatio;
}

export const ASPECT_WARNING = "Looks like a different screen size or a cropped screenshot";
