import type { Annotations } from "@shared/package-schema";
import { LIMITS } from "@shared/constants";
import { geometryCenter } from "@/lib/issues/rules";

/** "Expected (design specs)" for a pin/box (docs/PACKAGE-FORMAT.md §2): the text layer under its centre. */

const num = (n: number) => String(Number(n.toFixed(2)));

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
  const hit = annotations.texts
    .filter((t) => p.x >= t.box.x && p.x <= t.box.x + t.box.w && p.y >= t.box.y && p.y <= t.box.y + t.box.h)
    .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
  if (!hit) return null;
  const f = hit.font;
  const font = `${f.family} ${f.style} ${num(f.size)}/${f.lineHeightPx === null ? "auto" : num(f.lineHeightPx)}`;
  if (!hit.color) return font;
  const name = annotations.colors.find((c) => c.hex === hit.color)?.name;
  return `${font} · ${hit.color}${name ? ` (${name})` : ""}`;
}
