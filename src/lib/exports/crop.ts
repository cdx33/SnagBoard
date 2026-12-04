import type { IssueGeometry } from "@/lib/issues/types";

/** Geometry of `crop.png` (SPEC §9): the pin/box area of the target image plus padding. All values in image pixels. */

export const CROP_PADDING = 40;
/** A pin's area is this many *design* pixels square. */
export const PIN_AREA_DESIGN_PX = 600;
/** Boxes smaller than this (plus padding) are widened so there is some context. */
export const CROP_MIN_SIZE = 200;
export const CROP_MAX_OUTPUT = 1600;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CropMarker = { kind: "pin"; cx: number; cy: number } | { kind: "box"; left: number; top: number; width: number; height: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A window of `size` around `centre` that stays inside `0..max` (shifted, then shrunk if the image is smaller). */
function windowAround(centre: number, size: number, max: number): [number, number] {
  const s = Math.min(size, max);
  const start = clamp(centre - s / 2, 0, max - s);
  return [Math.round(start), Math.max(1, Math.round(s))];
}

/**
 * The region to cut from the image and where the marker goes inside it.
 * `pxPerDesignPx` = image pixels per design pixel (the design's `imageScale`; for a build shot its width ÷ frame width).
 */
export function cropPlan(g: IssueGeometry, image: { w: number; h: number }, pxPerDesignPx: number): { region: Rect; marker: CropMarker } {
  const px = g.x * image.w;
  const py = g.y * image.h;
  if (g.w === null || g.h === null) {
    const size = PIN_AREA_DESIGN_PX * pxPerDesignPx + 2 * CROP_PADDING;
    const [left, width] = windowAround(px, size, image.w);
    const [top, height] = windowAround(py, size, image.h);
    return { region: { left, top, width, height }, marker: { kind: "pin", cx: px - left, cy: py - top } };
  }
  const bw = g.w * image.w;
  const bh = g.h * image.h;
  const [left, width] = windowAround(px + bw / 2, Math.max(bw + 2 * CROP_PADDING, CROP_MIN_SIZE), image.w);
  const [top, height] = windowAround(py + bh / 2, Math.max(bh + 2 * CROP_PADDING, CROP_MIN_SIZE), image.h);
  return { region: { left, top, width, height }, marker: { kind: "box", left: px - left, top: py - top, width: bw, height: bh } };
}

export const SEVERITY_HEX = { P1: "#dc2626", P2: "#f59e0b", P3: "#2563eb" } as const;
