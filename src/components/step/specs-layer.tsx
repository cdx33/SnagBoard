"use client";

import { useMemo } from "react";
import type { Annotations } from "@shared/package-schema";
import { frameToNormalized } from "@/lib/step/coords";
import { textMatches, type SpecsSelection } from "@/lib/step/specs";

const pct = (n: number) => `${n * 100}%`;

/**
 * Text boxes on the design: thin outlines when the Specs overlay is on (hover details are in the Inspector),
 * filled highlights for the legend row that is selected.
 */
export function SpecsLayer({
  annotations,
  overlayOn,
  selection,
}: {
  annotations: Annotations;
  overlayOn: boolean;
  selection: SpecsSelection;
}) {
  const boxes = useMemo(
    () => annotations.texts.map((t) => ({ t, b: frameToNormalized(t.box, annotations.frame) })),
    [annotations],
  );
  if (!overlayOn && !selection) return null;

  return (
    <div className="pointer-events-none absolute inset-0" data-testid="specs-layer">
      {boxes.map(({ t, b }, i) => {
        const match = textMatches(t, selection);
        if (!overlayOn && !match) return null;
        return (
          <div
            key={`${t.nodeId}-${i}`}
            data-spec-box={match ? "match" : "text"}
            className={
              match
                ? "absolute rounded-[2px] bg-indigo-500/25 outline-2 outline-indigo-600"
                : "absolute outline-1 outline-indigo-500/70"
            }
            style={{
              left: pct(b.x),
              top: pct(b.y),
              width: pct(b.w),
              height: pct(b.h),
            }}
          />
        );
      })}
    </div>
  );
}
