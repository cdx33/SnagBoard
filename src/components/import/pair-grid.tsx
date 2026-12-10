"use client";

import type { Manifest } from "@shared/package-schema";
import { useState } from "react";
import { useLightboxSet } from "@/components/images/lightbox";
import type { LightboxItem } from "@/components/images/types";
import { Button } from "@/components/ui/button";
import type { PairChoice } from "@/lib/import/plan";
import { categoryName, PairSides } from "./pair-parts";
import { pairItem, useWizardImages } from "./wizard-images";

const LIMIT = 12;

/** Compact grid of detected phone/full pairs; click opens the Lightbox, side by side (SPEC §10, §11.1). */
export function PairGrid({ manifest, thumbs, choice }: { manifest: Manifest; thumbs: Record<string, string>; choice: PairChoice }) {
  const groups = manifest.variantGroups;
  const [showAll, setShowAll] = useState(false);
  const images = useWizardImages();
  const lightbox = useLightboxSet();
  const shown = showAll ? groups : groups.slice(0, LIMIT);
  const byKey = new Map(manifest.screens.map((s) => [s.key, s]));
  const open = (index: number) => {
    const items = groups.map((g) => pairItem(images, manifest, g)).filter((i): i is LightboxItem => i !== null);
    lightbox.show(items, index);
  };

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Detected pairs" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((g) => {
          const full = byKey.get(g.fullKey)!;
          return (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => open(groups.indexOf(g))}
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
      {lightbox.element}
    </div>
  );
}
