"use client";

import { useRef, type PointerEvent } from "react";
import type { OverlayTransform } from "@shared/expected-specs";

/**
 * Align mode (SPEC §6.1) on the overlaid build shot: drag moves it, the bottom-right handle scales it (top-left stays).
 * Covers the shot so no comment is started while aligning. Deltas are client px ÷ zoom = design px.
 */
export function AlignLayer({
  transform,
  zoom,
  buildWidth,
  onChange,
}: {
  transform: OverlayTransform;
  zoom: number;
  /** Fitted build width in display px (before the transform's scale). */
  buildWidth: number;
  onChange: (t: OverlayTransform) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "scale"; x: number; y: number; t: OverlayTransform } | null>(null);

  const start = (mode: "move" | "scale", e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    // Capture on the layer so its move/up handlers get every event, from the handle too.
    layer.current?.setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, t: transform };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / zoom;
    const dy = (e.clientY - d.y) / zoom;
    if (d.mode === "move") onChange({ ...d.t, dx: d.t.dx + Math.round(dx), dy: d.t.dy + Math.round(dy) });
    else onChange({ ...d.t, scale: d.t.scale + (e.clientX - d.x) / buildWidth });
  };
  const end = () => {
    drag.current = null;
  };
  // The stage is scaled by the transform: keep the handle a constant size.
  const inv = 1 / transform.scale;

  return (
    <div
      ref={layer}
      className="absolute inset-0 z-40 cursor-move"
      data-testid="align-layer"
      data-issue-ui=""
      onPointerDown={(e) => start("move", e)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div
        aria-hidden
        data-testid="align-handle"
        title="Drag to scale"
        className="absolute right-0 bottom-0 size-4 cursor-nwse-resize rounded-sm border-2 border-indigo-600 bg-white shadow"
        style={{ transform: `translate(50%, 50%) scale(${inv})` }}
        onPointerDown={(e) => start("scale", e)}
      />
    </div>
  );
}
