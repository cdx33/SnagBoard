"use client";

import { HandIcon, MessageSquarePlusIcon, MoveIcon, PipetteIcon, type LucideIcon } from "lucide-react";
import type { CanvasTool } from "./canvas-coords";

export type CanvasMode = CanvasTool | "align" | "read";

const MODES: Record<CanvasMode, { icon: LucideIcon; name: string; text: string }> = {
  comment: { icon: MessageSquarePlusIcon, name: "Comment", text: "click or drag on an image to add an issue" },
  hand: { icon: HandIcon, name: "Hand", text: "drag to pan" },
  picker: { icon: PipetteIcon, name: "Picker", text: "click to copy a colour · Esc to leave" },
  align: { icon: MoveIcon, name: "Align", text: "arrows move the screenshot · Enter or Esc = Done" },
  read: { icon: HandIcon, name: "Read-only", text: "scroll and zoom to look around" },
};

/** Says in plain words what a click on the canvas does now (SPEC §6.1). Sits just above the toolbar. */
export function ModeChip({ mode }: { mode: CanvasMode }) {
  const m = MODES[mode];
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="mode-chip"
      data-mode={mode}
      className="pointer-events-none flex max-w-full items-center gap-1.5 truncate rounded-full border bg-white/95 px-3 py-1 text-xs text-neutral-700 shadow-sm"
    >
      <m.icon className="size-3.5 shrink-0 text-indigo-600" aria-hidden />
      <span className="font-semibold text-neutral-900">{m.name}</span>
      <span aria-hidden>—</span>
      <span className="truncate">{m.text}</span>
    </div>
  );
}
