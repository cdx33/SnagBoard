"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LIMITS } from "@shared/constants";
import { boxFromPoints, passedThreshold } from "@/lib/issues/rules";
import type { IssueDto, IssueGeometry } from "@/lib/issues/types";
import type { Point } from "@/lib/step/coords";
import { useCanvasCoords, type CanvasTarget } from "@/components/step/canvas-coords";
import { DraftMarker, IssueMarker } from "./issue-marker";

type Press = { pointerId: number; x: number; y: number; n: Point };

/**
 * Pins and boxes on one image (design or build shot). In Comment mode a click makes a pin and a drag
 * of more than 8 px makes a box. Listens on the image stage itself, so the specs overlay underneath
 * keeps its hover tooltips.
 */
export function IssueLayer({
  target,
  issues,
  openNumber,
  draft,
  canCreate,
  movable,
  onPress,
  onCreate,
  onOpen,
  onMove,
  children,
}: {
  target: CanvasTarget;
  /** Issues to draw on this image (already filtered). */
  issues: IssueDto[];
  openNumber: number | null;
  /** The unsaved comment, when it is on this image. */
  draft: IssueGeometry | null;
  canCreate: boolean;
  movable: boolean;
  /** Called on a press on the empty image; return false to stop (e.g. it only closed a thread). */
  onPress: () => boolean;
  onCreate: (target: CanvasTarget, geometry: IssueGeometry, at: Point) => void;
  onOpen: (issue: IssueDto) => void;
  onMove: (issue: IssueDto, geometry: IssueGeometry) => void;
  /** Popovers anchored inside this image (draft / thread). */
  children?: ReactNode;
}) {
  const coords = useCanvasCoords();
  const root = useRef<HTMLDivElement>(null);
  const [band, setBand] = useState<IssueGeometry | null>(null);

  // Latest values for the native listeners.
  const live = useRef({ coords, canCreate, onPress, onCreate, target });
  useEffect(() => {
    live.current = { coords, canCreate, onPress, onCreate, target };
  });

  useEffect(() => {
    const stage = root.current?.parentElement;
    if (!stage) return;
    let press: Press | null = null;
    let boxing = false;

    const down = (e: PointerEvent) => {
      const l = live.current;
      if (e.button !== 0 || !l.canCreate || l.coords.panning) return;
      if (e.target instanceof Element && e.target.closest("[data-issue-ui]")) return;
      if (!l.onPress()) return;
      const n = l.coords.toNormalized(l.target, e.clientX, e.clientY);
      if (!n) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, n };
      boxing = false;
    };
    const move = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.pointerId) return;
      if (!boxing && !passedThreshold(e.clientX - press.x, e.clientY - press.y, LIMITS.boxDragThresholdPx)) return;
      boxing = true;
      const n = live.current.coords.toNormalized(live.current.target, e.clientX, e.clientY);
      if (n) setBand(boxFromPoints(press.n, n));
    };
    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.pointerId) return;
      const p = press;
      press = null;
      setBand(null);
      const l = live.current;
      if (boxing) {
        const n = l.coords.toNormalized(l.target, e.clientX, e.clientY);
        const box = n ? boxFromPoints(p.n, n) : null;
        if (box && (box.w ?? 0) > 0 && (box.h ?? 0) > 0) {
          l.onCreate(l.target, box, { x: box.x + (box.w ?? 0) / 2, y: box.y + (box.h ?? 0) / 2 });
          return;
        }
      }
      l.onCreate(l.target, { x: p.n.x, y: p.n.y, w: null, h: null }, p.n);
    };
    const cancel = () => {
      press = null;
      setBand(null);
    };
    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", cancel);
    return () => {
      stage.removeEventListener("pointerdown", down);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerup", up);
      stage.removeEventListener("pointercancel", cancel);
    };
  }, []);

  // The stage shows a crosshair while this is set (see ScreenCanvas).
  const crosshair = canCreate && !coords.panning;

  return (
    <div
      ref={root}
      className="pointer-events-none absolute inset-0"
      data-testid={`issue-layer-${target}`}
      data-crosshair={crosshair ? "" : undefined}
    >
      {issues.map((issue) => (
        <IssueMarker
          key={issue.id}
          issue={issue}
          target={target}
          selected={issue.number === openNumber}
          movable={movable}
          onOpen={onOpen}
          onMove={onMove}
        />
      ))}
      {draft ? <DraftMarker geometry={draft} /> : null}
      {band ? <DraftMarker geometry={band} /> : null}
      {children}
    </div>
  );
}
