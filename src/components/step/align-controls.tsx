"use client";

import { MoveIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { overlayLabel } from "@/lib/step/overlay";
import type { OverlayAlign } from "./use-overlay-align";

/** Overlay Align controls in the canvas toolbar (SPEC §6.1). */
export function AlignControls({ align }: { align: OverlayAlign }) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={align.active}
        onClick={() => align.setActive(!align.active)}
        className="aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
        title="Align the build shot: arrows move it (Shift = 10 px), + / − scale it, Esc when done"
      >
        <MoveIcon />
        {align.active ? "Done" : "Align"}
      </Button>
      {align.active || align.canReset ? (
        <span className="text-muted-foreground px-1 text-xs tabular-nums" data-testid="align-label">
          {overlayLabel(align.transform)}
        </span>
      ) : null}
      {align.canReset ? (
        <Button variant="ghost" size="sm" onClick={align.reset}>
          <RotateCcwIcon />
          Reset
        </Button>
      ) : null}
    </div>
  );
}
