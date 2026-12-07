"use client";

import type { CanvasTarget } from "./canvas-coords";

/**
 * Colour picker (SPEC §6.1): a click layer above the pins of one image. Click copies the colour, Shift+click the spec
 * line; it never creates or opens issues.
 */
export function PickerLayer({
  target,
  onPick,
}: {
  target: CanvasTarget;
  onPick: (target: CanvasTarget, clientX: number, clientY: number, shift: boolean) => void;
}) {
  return (
    <div
      data-testid={`picker-layer-${target}`}
      data-issue-ui=""
      className="absolute inset-0 z-30 cursor-crosshair"
      onPointerDown={(e) => {
        // Keep the issue layer from starting a pin or a box underneath.
        if (e.button === 0) e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onPick(target, e.clientX, e.clientY, e.shiftKey);
      }}
    />
  );
}
