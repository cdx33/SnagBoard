import type { Annotations } from "@shared/package-schema";
import { LIMITS } from "@shared/constants";
import { specLine, specsAt } from "@shared/expected-specs";
import { geometryCenter } from "@/lib/issues/rules";

/**
 * "Expected (design specs)" for an issue without stored `expectedSpecs` (created before B10; docs/PACKAGE-FORMAT.md §2):
 * the text layer under its centre.
 */

interface Target {
  target: "design" | "build";
  x: number;
  y: number;
  w: number | null;
  h: number | null;
}

/**
 * The centre in the design's frame units. A build shot is shown at the design's width, so x scales
 * with the frame width and y with the same factor; if the shot's shape differs a lot from the design
 * (a cropped or phone-sized shot of a long screen) the position can't be mapped and there is no match.
 */
function frameUnitPoint(i: Target, frame: { width: number; height: number }, shot: { width: number; height: number } | null) {
  const c = geometryCenter(i);
  if (i.target === "design") return { x: c.x * frame.width, y: c.y * frame.height };
  if (!shot) return null;
  const sameShape = Math.abs(shot.width / shot.height / (frame.width / frame.height) - 1) <= LIMITS.aspectWarnRatio;
  if (!sameShape) return null;
  return { x: c.x * frame.width, y: c.y * frame.height };
}

/** `Gotham Medium 14/14 · #542338 (Cherry Cocoa)`, or null when no annotated text box contains the centre. */
export function expectedSpecs(i: Target, annotations: Annotations | null, shot: { width: number; height: number } | null): string | null {
  if (!annotations) return null;
  const p = frameUnitPoint(i, annotations.frame, shot);
  if (!p) return null;
  const hit = specsAt(annotations, p, "text");
  return hit ? specLine(hit) : null;
}
