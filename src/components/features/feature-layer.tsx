"use client";

import { cn } from "cn";
import { frameToNormalized } from "@/lib/step/coords";
import type { FrameBox } from "@/lib/features/types";

const pct = (n: number) => `${n * 100}%`;

export type ScreenFeatureBox = { id: string; featureId: string; name: string; box: FrameBox };

/** Feature outlines on the design (SPEC §6.1, key F): dashed boxes with the feature name; the highlighted one is thicker. */
export function FeatureLayer({
  boxes,
  frame,
  highlight,
}: {
  boxes: readonly ScreenFeatureBox[];
  frame: { width: number; height: number };
  highlight: string | null;
}) {
  if (boxes.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="feature-layer">
      {boxes.map((o) => {
        const b = frameToNormalized(o.box, frame);
        const on = o.featureId === highlight;
        return (
          <div
            key={o.id}
            data-feature-box={o.name}
            className={cn("absolute rounded-[2px] border-dashed", on ? "border-[3px] border-teal-600 bg-teal-500/10" : "border-2 border-teal-500/80")}
            style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) }}
          >
            <span className={cn("absolute top-0 left-0 max-w-full truncate rounded-br px-1 text-[10px] leading-4 font-medium text-white", on ? "bg-teal-700" : "bg-teal-600/85")}>
              {o.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
