import {
  alternatives,
  containsPoint,
  deeper,
  nodeContaining,
  parentOf,
  pickAt,
  snapBox,
  type Box,
  type DesignNode,
  type EdgeIndex,
} from "@shared/design-tree";
import type { OverlayTransform } from "@shared/expected-specs";
import { buildToFrame, fittedBuildSize, frameToBuildWith, IDENTITY } from "./overlay";

/**
 * Precise element targeting (SPEC §6.1 hover inspect, §6.2 Levels / Box / Build image, B16): maps a point or box on
 * the design or a build shot to design frame px and picks the tree node there.
 */

type Size = { width: number; height: number };
type Point = { x: number; y: number };
export type TargetImage = "design" | "build";
export interface TargetShot extends Size {
  /** Live alignment (null: none saved → the shared-width guess). */
  overlay: OverlayTransform | null;
}

/** How a target image maps to design frame px. Null: a build shot that can't be mapped (no shot, cropped, …). */
export interface Mapping {
  toFrame: (n: Point) => Point;
  toTarget: (p: Point) => Point;
  /** Through the shared-width guess (build shot without a saved alignment). */
  approx: boolean;
  /** Frame px per 0..1 unit across the image (snap tolerance). */
  unit: number;
}

export function mappingFor(target: TargetImage, frame: Size, shot: TargetShot | null): Mapping | null {
  if (target === "design") {
    return {
      toFrame: (n) => ({ x: n.x * frame.width, y: n.y * frame.height }),
      toTarget: (p) => ({ x: p.x / frame.width, y: p.y / frame.height }),
      approx: false,
      unit: frame.width,
    };
  }
  if (!shot || buildToFrame({ x: 0, y: 0 }, shot, frame) === null) return null;
  const t = shot.overlay ?? IDENTITY;
  return {
    toFrame: (n) => buildToFrame(n, { ...shot, overlay: t }, frame)!,
    toTarget: (p) => frameToBuildWith(p, t, frame, shot),
    approx: shot.overlay === null,
    unit: fittedBuildSize(frame, shot).width * t.scale,
  };
}

/** A normalised box (0..1 on the target image) as a frame-px box. */
export function frameBoxOf(map: Mapping, n: Box): Box {
  const a = map.toFrame({ x: n.x, y: n.y });
  const b = map.toFrame({ x: n.x + n.w, y: n.y + n.h });
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** A frame-px box as a normalised box on the target image. */
export function targetBoxOf(map: Mapping, box: Box): Box {
  const a = map.toTarget({ x: box.x, y: box.y });
  const b = map.toTarget({ x: box.x + box.w, y: box.y + box.h });
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

/** The hover pick at `p`, keeping a chosen level while `p` stays inside it (`[` / `]`, SPEC §6.2 Levels). */
export function nodeAt(nodes: readonly DesignNode[], p: Point, level: number | null): number | null {
  const lv = level !== null ? nodes[level] : undefined;
  if (lv && containsPoint(lv.visibleBox, p)) return lv.index;
  return pickAt(nodes, p);
}

export interface LevelMods {
  /** Cmd/Ctrl+click: one level deeper. */
  deeper?: boolean;
  /** Alt+click: the parent. */
  parent?: boolean;
}

/** The node a click targets: the hover pick, one deeper or its parent. */
export function nodeForClick(nodes: readonly DesignNode[], p: Point, level: number | null, mods: LevelMods = {}): number | null {
  const i = nodeAt(nodes, p, level);
  if (i === null) return null;
  if (mods.deeper) return deeper(nodes, i, p);
  if (mods.parent) return parentOf(nodes, i);
  return i;
}

/** A drawn box's element: the smallest node that contains it, plus alternatives (SPEC §6.2 Box). */
export function nodeForBox(nodes: readonly DesignNode[], box: Box): { index: number | null; alternatives: number[] } {
  const index = nodeContaining(nodes, box);
  return { index, alternatives: alternatives(nodes, box, index) };
}

/**
 * Snaps a normalised box's edges to node edges within `tolPx` screen px (`stageWidth` = the image's width on screen).
 * Returns the snapped normalised box and the guide lines (normalised x / y).
 */
export function snapTargetBox(
  map: Mapping,
  edges: EdgeIndex,
  n: Box,
  tolPx: number,
  stageWidth: number,
): { box: Box; guides: { x: number[]; y: number[] } } {
  if (stageWidth <= 0) return { box: n, guides: { x: [], y: [] } };
  const tol = (tolPx / stageWidth) * map.unit;
  const snapped = snapBox(edges, frameBoxOf(map, n), tol);
  return {
    box: targetBoxOf(map, snapped.box),
    guides: {
      x: snapped.guides.x.map((x) => map.toTarget({ x, y: 0 }).x),
      y: snapped.guides.y.map((y) => map.toTarget({ x: 0, y }).y),
    },
  };
}
