"use client";

import { formatPx, type Measurement } from "@/lib/step/measure";
import type { InspectHit } from "./use-inspector";

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/**
 * On the design image (SPEC §6.1): a thin outline around the inspected element and, with Alt held, red spacing lines
 * with design-px labels to the nearest neighbours (solid) or the frame edges (dashed).
 */
export function InspectLayer({
  hover,
  measurement,
  frame,
}: {
  hover: InspectHit | null;
  measurement: Measurement | null;
  frame: { width: number; height: number };
}) {
  const box = hover?.element?.box;
  if (!box) return null;
  const { width: W, height: H } = frame;
  return (
    <div className="pointer-events-none absolute inset-0 z-[5]" data-testid="inspect-layer">
      <div
        data-testid="inspect-outline"
        className={hover.target === "design" ? "absolute outline-1 outline-sky-500" : "absolute outline-1 outline-dashed outline-sky-500"}
        style={{ left: pct(box.x, W), top: pct(box.y, H), width: pct(box.w, W), height: pct(box.h, H) }}
      />
      {measurement ? (
        <>
          <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            {measurement.lines
              .filter((l) => l.distance > 0)
              .map((l) => (
                <line
                  key={l.side}
                  x1={l.x1}
                  y1={l.y1}
                  x2={l.x2}
                  y2={l.y2}
                  stroke="#ef4444"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={l.to === "edge" ? "4 3" : undefined}
                />
              ))}
          </svg>
          {measurement.lines
            .filter((l) => l.distance > 0)
            .map((l) => (
              <span
                key={l.side}
                data-testid="measure-label"
                data-side={l.side}
                data-to={l.to}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-sm bg-red-500 px-1 text-[10px] leading-4 font-medium whitespace-nowrap text-white tabular-nums shadow-sm"
                style={{ left: pct((l.x1 + l.x2) / 2, W), top: pct((l.y1 + l.y2) / 2, H) }}
              >
                {formatPx(l.distance)}
              </span>
            ))}
        </>
      ) : null}
    </div>
  );
}
