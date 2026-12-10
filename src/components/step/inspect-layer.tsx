"use client";

import { formatPx, type Measurement } from "@/lib/step/measure";
import { targetBoxOf } from "@/lib/step/targeting";
import { NodeKindIcon } from "./node-kind-icon";
import type { InspectHit } from "./use-inspector";
import type { Targeting } from "./use-targeting";

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/** The hovered node's label (B16): type icon + name, the breadcrumb under it; "via alignment" from a build shot. */
function NodeLabel({ hit, top }: { hit: InspectHit; top: boolean }) {
  const el = hit.el;
  if (!el) return null;
  const via = hit.target === "build" ? (hit.approx ? "approximate" : "via alignment") : null;
  return (
    <div
      data-testid="inspect-label"
      data-kind={el.kind ?? undefined}
      className={
        "absolute left-0 flex max-w-72 flex-col rounded-sm bg-sky-600 px-1.5 py-0.5 text-[10px] leading-4 text-white shadow-sm " +
        (top ? "top-full mt-0.5" : "bottom-full mb-0.5")
      }
    >
      <span className="flex min-w-0 items-center gap-1 font-medium">
        <NodeKindIcon kind={el.kind} type={el.type} />
        <span className="truncate">{el.name}</span>
        {el.box ? (
          <span className="shrink-0 opacity-80 tabular-nums">
            {formatPx(el.box.w)}×{formatPx(el.box.h)}
          </span>
        ) : null}
        {via ? <span className="shrink-0 rounded-sm bg-white/20 px-1">{via}</span> : null}
      </span>
      {el.path && el.path !== el.name ? (
        <span className="truncate opacity-80" data-testid="inspect-breadcrumb">
          {el.path}
        </span>
      ) : null}
    </div>
  );
}

/** The hovered node outlined on the build shot, mapped back through the alignment (B16, Comment mode). */
export function BuildTargetOutline({ hover, targeting }: { hover: InspectHit | null; targeting: Targeting | null }) {
  if (!hover || hover.target !== "build" || hover.node === null || !targeting) return null;
  const map = targeting.map("build");
  const node = targeting.nodes[hover.node];
  if (!map || !node) return null;
  const b = targetBoxOf(map, node.visibleBox);
  return (
    <div className="pointer-events-none absolute inset-0 z-[5]" data-testid="build-target-layer">
      <div
        data-testid="build-target-outline"
        className="absolute outline-1 outline-sky-500"
        style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
      >
        <NodeLabel hit={hover} top={b.y < 0.04} />
      </div>
    </div>
  );
}

/**
 * On the design image (SPEC §6.1): a thin outline around the inspected element (with a tree: its type icon, name and
 * breadcrumb) and, with Alt held, red spacing lines with design-px labels to the nearest neighbours (solid) or the
 * frame edges (dashed).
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
        data-node={hover.el?.nodeId ?? undefined}
        style={{ left: pct(box.x, W), top: pct(box.y, H), width: pct(box.w, W), height: pct(box.h, H) }}
      >
        {hover.target === "design" ? <NodeLabel hit={hover} top={box.y < H * 0.04} /> : null}
      </div>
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
