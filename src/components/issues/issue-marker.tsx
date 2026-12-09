"use client";

import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { LIMITS } from "@shared/constants";
import { markerTone, moveGeometry, passedThreshold, resizeBox, sameGeometry, type Corner } from "@/lib/issues/rules";
import type { IssueDto, IssueGeometry } from "@/lib/issues/types";
import { useCanvasCoords, type CanvasTarget } from "@/components/step/canvas-coords";
import { BOX_OUTLINE, MARKER_FILL } from "./issue-styles";

const pct = (n: number) => `${n * 100}%`;
/** Smallest box while resizing, in display px. */
const MIN_BOX_PX = 8;

/** Absolute position (in % of the image) of a pin point or box rect. */
export function geometryStyle(g: IssueGeometry): CSSProperties {
  return g.w === null || g.h === null
    ? { left: pct(g.x), top: pct(g.y) }
    : { left: pct(g.x), top: pct(g.y), width: pct(g.w), height: pct(g.h) };
}

type Drag = {
  pointerId: number;
  kind: "move" | Corner;
  startX: number;
  startY: number;
  origin: IssueGeometry;
  active: boolean;
};

/**
 * A pin (numbered circle) or box (outline + number badge) for one issue (SPEC §6.2). In Comment mode
 * it can be dragged (4 px threshold so clicks never move it) and boxes resize from their corners.
 */
export function IssueMarker({
  issue,
  target,
  selected,
  movable,
  onOpen,
  onMove,
}: {
  issue: IssueDto;
  target: CanvasTarget;
  selected: boolean;
  movable: boolean;
  onOpen: (issue: IssueDto) => void;
  onMove: (issue: IssueDto, geometry: IssueGeometry) => void;
}) {
  const coords = useCanvasCoords();
  const [live, setLive] = useState<IssueGeometry | null>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const tone = markerTone(issue);
  // Duplicates are faded (SPEC §6.2) — still clickable, so the thread can say "Duplicate of #12".
  const dup = issue.duplicateOf !== null && !selected;
  const pending = issue.number === 0;
  const canDrag = movable && !pending && !coords.panning;
  const g: IssueGeometry = live ?? { x: issue.x, y: issue.y, w: issue.w, h: issue.h };
  const label = pending ? "…" : String(issue.number);
  const name = `Issue #${issue.number}: ${issue.elementName}`;

  /** Pointer down on the badge/edges (`data-drag="move"`) or a corner handle (`data-drag="se"`…). */
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !canDrag) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const kind = (e.currentTarget.dataset.drag ?? "move") as Drag["kind"];
    drag.current = { pointerId: e.pointerId, kind, startX: e.clientX, startY: e.clientY, origin: g, active: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.active && !passedThreshold(dx, dy, LIMITS.moveDragThresholdPx)) return;
    d.active = true;
    const r = coords.getRect(target);
    if (!r || r.width === 0 || r.height === 0) return;
    if (d.kind === "move") {
      setLive(moveGeometry(d.origin, dx / r.width, dy / r.height));
    } else {
      const p = coords.toNormalized(target, e.clientX, e.clientY);
      if (p) setLive(resizeBox(d.origin, d.kind, p, { w: MIN_BOX_PX / r.width, h: MIN_BOX_PX / r.height }));
    }
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    suppressClick.current = true;
    setLive(null);
    if (live && !sameGeometry(live, d.origin)) onMove(issue, live);
  };
  const onPointerCancel = () => {
    drag.current = null;
    setLive(null);
  };
  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (!pending) onOpen(issue);
  };
  const handlers = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };

  const badge = (
    <button
      type="button"
      data-issue-ui=""
      data-issue-number={issue.number}
      aria-label={name}
      aria-pressed={selected}
      data-drag="move"
      onClick={onClick}
      {...handlers}
      className={cn(
        "pointer-events-auto flex size-6 items-center justify-center rounded-full border-2 text-[11px] leading-none font-semibold shadow-md transition-shadow outline-none select-none",
        "focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2",
        MARKER_FILL[tone],
        selected && "ring-2 ring-indigo-600 ring-offset-2",
        canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
        pending && "opacity-70",
      )}
    >
      {tone === "resolved" ? <CheckIcon className="size-3.5" strokeWidth={3} /> : label}
    </button>
  );

  if (issue.shape === "pin") {
    return (
      <div
        className={cn("pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2", dup && "opacity-50")}
        style={geometryStyle(g)}
        data-issue-marker={issue.number}
        data-duplicate={dup || undefined}
      >
        {badge}
      </div>
    );
  }

  const edge = "pointer-events-auto absolute";
  return (
    <div
      className={cn(
        "group pointer-events-none absolute z-10 rounded-[3px] border-2",
        BOX_OUTLINE[tone],
        selected && "outline-2 outline-offset-1 outline-indigo-600",
        dup && "opacity-50",
      )}
      style={geometryStyle(g)}
      data-issue-marker={issue.number}
      data-duplicate={dup || undefined}
    >
      {/* Edges move the box (the inside stays clickable for new comments). */}
      {canDrag
        ? (["top-[-5px] inset-x-0 h-2", "bottom-[-5px] inset-x-0 h-2", "left-[-5px] inset-y-0 w-2", "right-[-5px] inset-y-0 w-2"] as const).map((pos) => (
            <div key={pos} data-issue-ui="" data-drag="move" className={cn(edge, pos, "cursor-move")} onClick={onClick} {...handlers} />
          ))
        : null}
      <div className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2">{badge}</div>
      {/* The badge sits on the top-left corner, so that corner has no handle. */}
      {canDrag
        ? (
            [
              ["ne", "top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize"],
              ["sw", "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize"],
              ["se", "bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize"],
            ] as const
          )
            .map(([corner, pos]) => (
              <div
                key={corner}
                data-issue-ui=""
                data-drag={corner}
                aria-hidden
                onClick={(e) => e.stopPropagation()}
                {...handlers}
                className={cn(
                  edge,
                  pos,
                  "size-2.5 rounded-[2px] border border-indigo-600 bg-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100",
                  selected && "opacity-100",
                )}
              />
            ))
        : null}
    </div>
  );
}

/** The not-yet-saved comment's marker (dashed indigo). */
export function DraftMarker({ geometry }: { geometry: IssueGeometry }) {
  if (geometry.w === null || geometry.h === null) {
    return (
      <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2" style={geometryStyle(geometry)} data-testid="draft-marker">
        <div className="size-6 rounded-full border-2 border-dashed border-indigo-600 bg-indigo-100 shadow-md" />
      </div>
    );
  }
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-[3px] border-2 border-dashed border-indigo-600 bg-indigo-500/10"
      style={geometryStyle(geometry)}
      data-testid="draft-marker"
    />
  );
}
