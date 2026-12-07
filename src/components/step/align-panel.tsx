"use client";

import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, MinusIcon, MoveIcon, PlusIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { OverlayTransform } from "@shared/expected-specs";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { Hint } from "@/components/app/hint";
import { Button } from "@/components/ui/button";
import { fitDesignWidth, skipStatusBar } from "@/lib/step/overlay";
import type { OverlayAlign } from "./use-overlay-align";

const round1 = (n: number) => Math.round(n * 10) / 10;

function Arrow({ label, keys, onClick, children }: { label: string; keys: string; onClick: () => void; children: ReactNode }) {
  return (
    <Hint label={label} keys={keys}>
      <Button variant="outline" size="icon-sm" aria-label={label} onClick={onClick}>
        {children}
      </Button>
    </Hint>
  );
}

/** Number field that keeps what you type and applies it when it is a number (Enter or leaving the field). */
function NumberField({ label, value, suffix, onCommit }: { label: string; value: number; suffix?: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft.replace(",", ".").replace("−", "-"));
    if (draft.trim() !== "" && Number.isFinite(n)) onCommit(n);
    setDraft(null);
  };
  return (
    <label className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-neutral-600">
      <span className="w-9 shrink-0">{label}</span>
      <span className="flex min-w-0 flex-1 items-center rounded-md border bg-white pr-1.5 focus-within:ring-2 focus-within:ring-indigo-500/40">
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          value={draft ?? String(round1(value))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") setDraft(null);
          }}
          className="w-full min-w-0 bg-transparent px-1.5 py-1 text-xs text-neutral-900 tabular-nums outline-none"
        />
        {suffix ? <span className="text-muted-foreground text-[11px]">{suffix}</span> : null}
      </span>
    </label>
  );
}

/**
 * Align mode (SPEC §6.1): floating panel over the canvas while Align is on. Moves and scales the build shot over the
 * design; everything is saved per build shot (so per platform).
 */
export function AlignPanel({
  align,
  platform,
  designStatusBar,
  frame,
}: {
  align: OverlayAlign;
  platform: Platform;
  /** The design's own status bar height (design px), 0 when it has none. */
  designStatusBar: number;
  frame: { width: number; height: number };
}) {
  const t = align.transform;
  const set = (next: Partial<OverlayTransform>) => align.change({ ...t, ...next });
  return (
    <div
      role="region"
      aria-label="Align"
      data-testid="align-panel"
      data-issue-ui=""
      className="absolute top-12 right-3 z-30 flex w-64 flex-col gap-3 rounded-xl border bg-white p-3 text-sm shadow-lg"
    >
      <div className="flex items-center gap-2">
        <MoveIcon className="size-4 text-indigo-600" aria-hidden />
        <h2 className="font-semibold">Align {PLATFORM_LABEL[platform]} screenshot</h2>
        <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Close Align" onClick={() => align.setActive(false)}>
          <XIcon />
        </Button>
      </div>
      <p className="text-muted-foreground -mt-1.5 text-xs leading-snug" data-testid="align-hint">
        Arrow keys move it · Shift = 10 px · + / − scale · Enter or Esc = Done
      </p>

      <div className="flex items-end gap-3">
        <div className="grid shrink-0 grid-cols-3 gap-1" role="group" aria-label="Move">
          <span />
          <Arrow label="Move up" keys="↑" onClick={() => align.move(0, -1)}>
            <ArrowUpIcon />
          </Arrow>
          <span />
          <Arrow label="Move left" keys="←" onClick={() => align.move(-1, 0)}>
            <ArrowLeftIcon />
          </Arrow>
          <Arrow label="Move down" keys="↓" onClick={() => align.move(0, 1)}>
            <ArrowDownIcon />
          </Arrow>
          <Arrow label="Move right" keys="→" onClick={() => align.move(1, 0)}>
            <ArrowRightIcon />
          </Arrow>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <NumberField label="X" value={t.dx} suffix="px" onCommit={(dx) => set({ dx })} />
          <NumberField label="Y" value={t.dy} suffix="px" onCommit={(dy) => set({ dy })} />
        </div>
      </div>

      <div className="flex items-end gap-1" role="group" aria-label="Size">
        <Arrow label="Scale down" keys="−" onClick={() => align.scaleStep(-1)}>
          <MinusIcon />
        </Arrow>
        <div className="min-w-0 flex-1">
          <NumberField label="Scale" value={t.scale * 100} suffix="%" onCommit={(pct) => set({ scale: pct / 100 })} />
        </div>
        <Arrow label="Scale up" keys="+" onClick={() => align.scaleStep(1)}>
          <PlusIcon />
        </Arrow>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button variant="outline" size="sm" onClick={() => align.change(fitDesignWidth(t, frame))} title="Scale 100 % and line up the left edges">
          Fit to design width
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => align.change(skipStatusBar(t, platform, designStatusBar, frame))}
          title="Move the screenshot up so the content below the status bar lines up with the design"
        >
          Skip status bar
        </Button>
        <Button variant="ghost" size="sm" onClick={align.reset} disabled={!align.canReset}>
          <RotateCcwIcon /> Reset
        </Button>
        <Button size="sm" onClick={() => align.setActive(false)}>
          Done
        </Button>
      </div>
    </div>
  );
}
