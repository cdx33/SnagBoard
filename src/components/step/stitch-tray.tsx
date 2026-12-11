"use client";

import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon, LayersIcon, PlusIcon, XIcon } from "lucide-react";
import { useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { LIMITS } from "@shared/constants";
import type { StitchApi } from "./use-stitch";

/**
 * Stitch tray (SPEC §6.1 Stitch): a small panel over the build pane. Order = file order; drag a thumbnail (or use ← / →)
 * to reorder. While it is open, paste and drops add to it (wired in the step view).
 */
export function StitchTray({ api, onAddFiles }: { api: StitchApi; onAddFiles: () => void }) {
  const items = api.tray;
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  if (!items) return null;
  const n = items.length;
  const ready = n >= LIMITS.stitchMinParts && n <= LIMITS.stitchMaxParts;

  const onDragOver = (e: DragEvent, i: number) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    setOverIndex(i);
  };
  const onDrop = (e: DragEvent, i: number) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    api.move(dragId, i);
    setDragId(null);
    setOverIndex(null);
  };

  return (
    <section
      aria-label="Stitch tray"
      data-testid="stitch-tray"
      className="absolute inset-x-3 top-11 z-30 flex flex-col gap-2 rounded-xl border bg-white p-3 shadow-lg"
    >
      <div className="flex items-center gap-2">
        <LayersIcon className="size-4 text-indigo-600" />
        <p className="text-sm font-medium">Stitch screenshots</p>
        <span className="text-muted-foreground text-xs">
          {n} of {LIMITS.stitchMaxParts} · top to bottom
        </span>
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close the stitch tray" onClick={api.cancelTray}>
          <XIcon />
        </Button>
      </div>
      {n === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
          Add 2–6 overlapping screenshots, top of the screen first: drop them here, choose files, or paste them one after another with{" "}
          <kbd className="font-sans">Ctrl/⌘ V</kbd>.
        </p>
      ) : (
        <ol className="flex gap-2 overflow-x-auto pb-1" aria-label="Screenshots to stitch">
          {items.map((item, i) => (
            <li
              key={item.id}
              draggable
              onDragStart={(e) => {
                setDragId(item.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", item.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverIndex(null);
              }}
              onDragOver={(e) => onDragOver(e, i)}
              onDrop={(e) => onDrop(e, i)}
              data-testid="stitch-tray-item"
              className={cn(
                "group relative flex w-20 shrink-0 cursor-grab flex-col gap-1 rounded-lg border bg-neutral-50 p-1",
                dragId === item.id && "opacity-50",
                overIndex === i && dragId !== item.id && "ring-2 ring-indigo-500",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
              <img src={item.src} alt={`Screenshot ${i + 1}: ${item.name}`} className="h-28 w-full rounded object-cover object-top" draggable={false} />
              <span className="absolute top-1.5 left-1.5 rounded bg-black/60 px-1.5 text-[11px] font-medium text-white">{i + 1}</span>
              <span className="truncate text-[11px]" title={item.name}>
                {item.name}
              </span>
              <span className="flex items-center justify-between">
                <Button variant="ghost" size="icon-xs" aria-label={`Move screenshot ${i + 1} earlier`} disabled={i === 0} onClick={() => api.move(item.id, i - 1)}>
                  <ChevronLeftIcon />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label={`Remove screenshot ${i + 1}`} onClick={() => api.remove(item.id)}>
                  <XIcon />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label={`Move screenshot ${i + 1} later`} disabled={i === n - 1} onClick={() => api.move(item.id, i + 1)}>
                  <ChevronRightIcon />
                </Button>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onAddFiles} disabled={n >= LIMITS.stitchMaxParts}>
          <PlusIcon /> Add files
        </Button>
        <span className="text-muted-foreground text-xs">
          {n < LIMITS.stitchMinParts ? `Add ${LIMITS.stitchMinParts - n} more to stitch.` : "Drag to reorder. Each needs some overlap with the next."}
        </span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={api.cancelTray}>
          Cancel
        </Button>
        <Button size="sm" onClick={api.stitch} disabled={!ready}>
          Stitch ({n})
        </Button>
      </div>
    </section>
  );
}
