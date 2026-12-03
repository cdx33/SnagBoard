"use client";

import { useMemo, useState } from "react";
import type { Annotations } from "@shared/package-schema";
import { frameToNormalized } from "@/lib/step/coords";
import { colorNames, textMatches, textTooltip, type SpecsSelection } from "@/lib/step/specs";

const pct = (n: number) => `${n * 100}%`;

/**
 * Text boxes on the design: thin outlines when the Specs overlay is on (hover → spec tooltip),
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
  const [hover, setHover] = useState<number | null>(null);
  const names = useMemo(() => colorNames(annotations), [annotations]);
  const boxes = useMemo(
    () => annotations.texts.map((t) => ({ t, b: frameToNormalized(t.box, annotations.frame) })),
    [annotations],
  );
  if (!overlayOn && !selection) return null;
  const hovered = hover !== null && overlayOn ? boxes[hover] : undefined;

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
                : "absolute outline-1 outline-indigo-500/70 hover:bg-indigo-500/10"
            }
            style={{
              left: pct(b.x),
              top: pct(b.y),
              width: pct(b.w),
              height: pct(b.h),
              pointerEvents: overlayOn ? "auto" : "none",
            }}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover((h) => (h === i ? null : h))}
          />
        );
      })}
      {hovered ? (
        <div
          role="tooltip"
          className="absolute z-10 max-w-80 -translate-y-full rounded-md bg-neutral-900 px-2 py-1 text-xs whitespace-nowrap text-white shadow-md"
          style={{ left: pct(hovered.b.x), top: `calc(${pct(hovered.b.y)} - 4px)` }}
        >
          <div>{textTooltip(hovered.t, names)}</div>
          <div className="text-neutral-400">{hovered.t.name}</div>
        </div>
      ) : null}
    </div>
  );
}
