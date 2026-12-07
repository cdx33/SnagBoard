import type { Annotations } from "@shared/package-schema";
import type { AnnotatedElement } from "@shared/expected-specs";

/**
 * Spacing measure (SPEC §6.1, Alt/Option + hover). All values in frame units (design px).
 * A neighbour on a side is an annotated box (text or layer) that lies entirely on that side of the hovered box
 * (touching allowed) and overlaps it on the other axis; the nearest one wins. With none, the line goes to the frame edge.
 */

export type Side = "top" | "bottom" | "left" | "right";
export const SIDES: readonly Side[] = ["top", "bottom", "left", "right"];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MeasureLine {
  side: Side;
  /** "neighbour" = nearest annotated box; "edge" = the frame edge. */
  to: "neighbour" | "edge";
  distance: number;
  /** Line endpoints (frame units): from the hovered box's edge to the neighbour/edge. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Measurement {
  lines: MeasureLine[];
  /** Distances to the four frame edges. */
  frame: Record<Side, number>;
}

const EPS = 1e-6;

/** Positive overlap of [a0, a1] and [b0, b1] (0 when they only touch or are apart). */
function overlap(a0: number, a1: number, b0: number, b1: number): [number, number] | null {
  const lo = Math.max(a0, b0);
  const hi = Math.min(a1, b1);
  return hi - lo > EPS ? [lo, hi] : null;
}

const same = (a: Box, b: Box) => Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS && Math.abs(a.w - b.w) < EPS && Math.abs(a.h - b.h) < EPS;

/** All annotated boxes except the element itself. */
export function otherBoxes(a: Annotations, el: AnnotatedElement): Box[] {
  const out: Box[] = [];
  a.texts.forEach((t, i) => {
    if (!(el.kind === "text" && el.index === i)) out.push(t.box);
  });
  a.layers.forEach((l, i) => {
    if (!(el.kind === "layer" && el.index === i)) out.push(l.box);
  });
  return out.filter((b) => b.w > 0 && b.h > 0 && !same(b, el.box));
}

/** Nearest neighbour (or frame edge) on each side of `box`, plus the four frame-edge distances. */
export function measure(box: Box, others: readonly Box[], frame: { width: number; height: number }): Measurement {
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const edges: Record<Side, number> = { top: box.y, bottom: frame.height - bottom, left: box.x, right: frame.width - right };

  const best: Record<Side, { gap: number; mid: number } | null> = { top: null, bottom: null, left: null, right: null };
  const offer = (side: Side, gap: number, span: [number, number]) => {
    const cur = best[side];
    if (gap < -EPS) return;
    if (!cur || gap < cur.gap) best[side] = { gap: Math.max(0, gap), mid: (span[0] + span[1]) / 2 };
  };
  for (const o of others) {
    const ox = overlap(box.x, right, o.x, o.x + o.w);
    const oy = overlap(box.y, bottom, o.y, o.y + o.h);
    if (ox && o.y + o.h <= box.y + EPS) offer("top", box.y - (o.y + o.h), ox);
    if (ox && o.y >= bottom - EPS) offer("bottom", o.y - bottom, ox);
    if (oy && o.x + o.w <= box.x + EPS) offer("left", box.x - (o.x + o.w), oy);
    if (oy && o.x >= right - EPS) offer("right", o.x - right, oy);
  }

  const lines: MeasureLine[] = SIDES.map((side): MeasureLine => {
    const n = best[side];
    const to = n ? "neighbour" : "edge";
    const distance = n ? n.gap : edges[side];
    const vertical = side === "top" || side === "bottom";
    const at = n ? n.mid : vertical ? cx : cy;
    switch (side) {
      case "top":
        return { side, to, distance, x1: at, y1: box.y, x2: at, y2: box.y - distance };
      case "bottom":
        return { side, to, distance, x1: at, y1: bottom, x2: at, y2: bottom + distance };
      case "left":
        return { side, to, distance, x1: box.x, y1: at, x2: box.x - distance, y2: at };
      case "right":
        return { side, to, distance, x1: right, y1: at, x2: right + distance, y2: at };
    }
  });
  return { lines, frame: edges };
}

/** `24`, `12.5` — design px for labels. */
export function formatPx(n: number): string {
  return String(Math.round(n * 100) / 100);
}
