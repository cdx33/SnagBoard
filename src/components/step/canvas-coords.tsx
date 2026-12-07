"use client";

import { createContext, useContext } from "react";
import type { ImageRect, Point } from "@/lib/step/coords";

export type CanvasTarget = "design" | "build";

/** Canvas tool (SPEC §6.2): Comment (default), Hand or Colour picker. */
export type CanvasTool = "comment" | "hand" | "picker";

/**
 * Live coordinate helpers for the canvas (B05 pins use these). Rects come from the image elements,
 * so zoom, scroll and overlay mode are always accounted for.
 */
export interface CanvasCoords {
  /** Current zoom: display px per frame px. */
  zoom: number;
  frame: { width: number; height: number };
  getRect(target: CanvasTarget): ImageRect | null;
  /** Client px → 0..1 on the target image (clamped), or null when that image isn't shown. */
  toNormalized(target: CanvasTarget, clientX: number, clientY: number): Point | null;
  /** 0..1 on the target image → client px. */
  toClient(target: CanvasTarget, n: Point): Point | null;
  /** True while dragging would pan (Hand tool or Space held): pins must not be created or moved. */
  panning: boolean;
  /** Scrolls the pane showing `target` so the normalised point sits in its middle. */
  scrollToCenter(target: CanvasTarget, n: Point): void;
}

export const CanvasCoordsContext = createContext<CanvasCoords | null>(null);

export function useCanvasCoords(): CanvasCoords {
  const ctx = useContext(CanvasCoordsContext);
  if (!ctx) throw new Error("useCanvasCoords must be used inside <ScreenCanvas>");
  return ctx;
}
