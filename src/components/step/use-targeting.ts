"use client";

import { useEffect, useMemo, useRef } from "react";
import { deeper, edgeIndex, expandTree, parentOf, type Box, type DesignNode } from "@shared/design-tree";
import type { Annotations } from "@shared/package-schema";
import {
  mappingFor,
  nodeAt,
  nodeForBox,
  nodeForClick,
  snapTargetBox,
  type LevelMods,
  type Mapping,
  type TargetImage,
  type TargetShot,
} from "@/lib/step/targeting";

type Point = { x: number; y: number };

/** Where a point or box lands in the tree. `unmapped`: a build shot that can't be mapped to the design. */
export interface TargetResult {
  index: number | null;
  frame: Point | null;
  approx: boolean;
  unmapped: boolean;
}

/** Snap tolerance while drawing a box (SPEC §6.2 Box). */
export const SNAP_PX = 6;

/**
 * The screen's design tree (B16) and how points on the design or the build shot land on it. Null when the package has
 * no tree (made before B16): callers fall back to texts and named layers. Holds the hover level (`[` / `]`).
 */
export function useTargeting({
  annotations,
  frame,
  shot,
}: {
  annotations: Annotations | undefined;
  frame: { width: number; height: number };
  shot: TargetShot | null;
}) {
  const nodes = useMemo<DesignNode[] | null>(
    () => (annotations?.tree ? expandTree(annotations.tree, annotations.colors) : null),
    [annotations],
  );
  const edges = useMemo(() => (nodes ? edgeIndex(nodes, frame) : null), [frame, nodes]);
  const level = useRef<number | null>(null);
  useEffect(() => {
    level.current = null;
  }, [nodes]);

  return useMemo(() => {
    if (!nodes || !edges) return null;
    const map = (target: TargetImage): Mapping | null => mappingFor(target, frame, shot);
    const locate = (target: TargetImage, n: Point, pick: (p: Point) => number | null): TargetResult => {
      const m = map(target);
      if (!m) return { index: null, frame: null, approx: false, unmapped: true };
      const p = m.toFrame(n);
      return { index: pick(p), frame: p, approx: m.approx, unmapped: false };
    };
    return {
      nodes,
      map,
      /** The hover pick (level-aware; leaving the chosen level's node drops it). */
      at(target: TargetImage, n: Point): TargetResult {
        return locate(target, n, (p) => {
          const i = nodeAt(nodes, p, level.current);
          if (i !== level.current) level.current = null;
          return i;
        });
      },
      /** A click: the hover pick, Cmd/Ctrl one deeper, Alt the parent. */
      click(target: TargetImage, n: Point, mods: LevelMods): TargetResult {
        return locate(target, n, (p) => nodeForClick(nodes, p, level.current, mods));
      },
      /** A drawn box (normalised): the smallest containing node and alternatives. */
      box(target: TargetImage, n: Box): TargetResult & { alternatives: number[] } {
        const m = map(target);
        if (!m) return { index: null, frame: null, approx: false, unmapped: true, alternatives: [] };
        const a = m.toFrame({ x: n.x, y: n.y });
        const b = m.toFrame({ x: n.x + n.w, y: n.y + n.h });
        const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
        const found = nodeForBox(nodes, box);
        return { ...found, frame: { x: box.x + box.w / 2, y: box.y + box.h / 2 }, approx: m.approx, unmapped: false };
      },
      /** Snaps a box being drawn to node edges (null: no mapping). */
      snap(target: TargetImage, n: Box, stageWidth: number) {
        const m = map(target);
        return m ? snapTargetBox(m, edges, n, SNAP_PX, stageWidth) : null;
      },
      /** `[`: the parent of `current`. */
      up(current: number) {
        level.current = parentOf(nodes, current);
      },
      /** `]`: one level deeper under `p` (frame px). */
      down(current: number, p: Point) {
        level.current = deeper(nodes, current, p);
      },
    };
  }, [edges, frame, nodes, shot]);
}

export type Targeting = NonNullable<ReturnType<typeof useTargeting>>;
