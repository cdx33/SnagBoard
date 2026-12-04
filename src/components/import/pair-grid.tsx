"use client";

import type { Manifest } from "@shared/package-schema";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { PairChoice } from "@/lib/import/plan";
import { categoryName, PairSides } from "./pair-parts";

const LIMIT = 12;

/** Compact grid of detected phone/full pairs; click opens a larger side-by-side preview. */
export function PairGrid({ manifest, thumbs, choice }: { manifest: Manifest; thumbs: Record<string, string>; choice: PairChoice }) {
  const groups = manifest.variantGroups;
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = showAll ? groups : groups.slice(0, LIMIT);
  const byKey = new Map(manifest.screens.map((s) => [s.key, s]));

  const current = open === null ? null : groups[open];
  const move = (delta: number) => setOpen((i) => (i === null ? i : (i + delta + groups.length) % groups.length));

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Detected pairs" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((g) => {
          const full = byKey.get(g.fullKey)!;
          return (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => setOpen(groups.indexOf(g))}
                aria-label={`Preview pair ${full.displayName}`}
                className="hover:border-neutral-300 flex w-full flex-col gap-2 rounded-xl border bg-white p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <PairSides manifest={manifest} thumbs={thumbs} group={g} choice={choice} />
                <span className="text-muted-foreground text-xs">
                  {categoryName(manifest, full)} · {Math.round(g.similarity * 100)}% similar
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {groups.length > LIMIT && !showAll ? (
        <Button variant="outline" className="self-start" onClick={() => setShowAll(true)}>
          Show all {groups.length}
        </Button>
      ) : null}

      <Dialog open={current !== null} onOpenChange={(o) => (o ? null : setOpen(null))}>
        <DialogContent
          className="sm:max-w-3xl"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") move(1);
            else if (e.key === "ArrowLeft") move(-1);
          }}
        >
          {current ? (
            <>
              <DialogTitle>{byKey.get(current.fullKey)!.displayName}</DialogTitle>
              <DialogDescription>
                Pair {(open ?? 0) + 1} of {groups.length} · {Math.round(current.similarity * 100)}% similar · ← → to move, Esc to close
              </DialogDescription>
              <div className="flex max-h-[70vh] justify-center overflow-auto">
                <PairSides manifest={manifest} thumbs={thumbs} group={current} choice={choice} width={260} />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
