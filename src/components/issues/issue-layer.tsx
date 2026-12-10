"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LIMITS } from "@shared/constants";
import { boxFromPoints, passedThreshold } from "@/lib/issues/rules";
import type { IssueDto, IssueGeometry } from "@/lib/issues/types";
import type { Point } from "@/lib/step/coords";
import { useCanvasCoords, type CanvasTarget } from "@/components/step/canvas-coords";
import { DraftMarker, IssueMarker } from "./issue-marker";

type Press = { pointerId: number; x: number; y: number; n: Point };
type NBox = { x: number; y: number; w: number; h: number };
type Guides = { x: number[]; y: number[] };

/** Cmd/Ctrl+click: one level deeper; Alt+click: the parent (SPEC §6.2 Levels). */
export interface ClickMods {
  deeper: boolean;
  parent: boolean;
}

/** Snaps a box being drawn (normalised) to design node edges; null = no snapping here. */
export type SnapFn = (target: CanvasTarget, box: NBox, stageWidth: number) => { box: NBox; guides: Guides } | null;

/**
 * Pins and boxes on one image (design or build shot). In Comment mode a click makes a pin and a drag
 * of more than 8 px makes a box. Listens on the image stage itself, so the specs overlay underneath
 * keeps its hover tooltips. With a design tree, a box's edges snap to node edges (Shift: no snap).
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
  snap,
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
  onCreate: (target: CanvasTarget, geometry: IssueGeometry, at: Point, mods: ClickMods) => void;
  onOpen: (issue: IssueDto) => void;
  onMove: (issue: IssueDto, geometry: IssueGeometry) => void;
  snap?: SnapFn;
  /** Popovers anchored inside this image (draft / thread). */
  children?: ReactNode;
}) {
  const coords = useCanvasCoords();
  const root = useRef<HTMLDivElement>(null);
  const [band, setBand] = useState<IssueGeometry | null>(null);
  const [guides, setGuides] = useState<Guides | null>(null);

  // Latest values for the native listeners.
  const live = useRef({ coords, canCreate, onPress, onCreate, target, snap });
  useEffect(() => {
    live.current = { coords, canCreate, onPress, onCreate, target, snap };
  });

  useEffect(() => {
    const stage = root.current?.parentElement;
    if (!stage) return;
    let press: Press | null = null;
    let boxing = false;

    /** The band from the press to `e`, snapped unless Shift is held. */
    const bandTo = (p: Press, e: PointerEvent): { box: NBox; guides: Guides | null } | null => {
      const l = live.current;
      const n = l.coords.toNormalized(l.target, e.clientX, e.clientY);
      if (!n) return null;
      const raw = boxFromPoints(p.n, n);
      const box = { x: raw.x, y: raw.y, w: raw.w ?? 0, h: raw.h ?? 0 };
      if (e.shiftKey || !l.snap) return { box, guides: null };
      const snapped = l.snap(l.target, box, stage.getBoundingClientRect().width);
      return snapped ?? { box, guides: null };
    };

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
      const b = bandTo(press, e);
      if (b) {
        setBand(b.box);
        setGuides(b.guides);
      }
    };
    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.pointerId) return;
      const p = press;
      press = null;
      setBand(null);
      setGuides(null);
      const l = live.current;
      const mods = { deeper: e.metaKey || e.ctrlKey, parent: e.altKey && !(e.metaKey || e.ctrlKey) };
      if (boxing) {
        const box = bandTo(p, e)?.box;
        if (box && box.w > 0 && box.h > 0) {
          l.onCreate(l.target, box, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, mods);
          return;
        }
      }
      l.onCreate(l.target, { x: p.n.x, y: p.n.y, w: null, h: null }, p.n, mods);
    };
    const cancel = () => {
      press = null;
      setBand(null);
      setGuides(null);
    };
    // macOS: Ctrl+click opens the context menu; in Comment mode it means "one level deeper".
    const menu = (e: MouseEvent) => {
      if (e.ctrlKey && live.current.canCreate && !(e.target instanceof Element && e.target.closest("[data-issue-ui]"))) e.preventDefault();
    };
    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", cancel);
    stage.addEventListener("contextmenu", menu);
    return () => {
      stage.removeEventListener("contextmenu", menu);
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
      {guides
        ? [
            ...guides.x.map((x, i) => (
              <span key={`x${i}`} data-testid="snap-guide" className="absolute inset-y-0 w-px bg-fuchsia-500" style={{ left: `${x * 100}%` }} />
            )),
            ...guides.y.map((y, i) => (
              <span key={`y${i}`} data-testid="snap-guide" className="absolute inset-x-0 h-px bg-fuchsia-500" style={{ top: `${y * 100}%` }} />
            )),
          ]
        : null}
      {children}
    </div>
  );
}
