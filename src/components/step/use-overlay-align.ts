"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { OverlayTransform } from "@shared/expected-specs";
import { isEditableTarget } from "@/hooks/use-shortcuts";
import { requestJson } from "@/lib/api-client";
import { IDENTITY, clampOverlay, isIdentity, nudge, scaleAboutCentre } from "@/lib/step/overlay";
import type { StepBuildShot } from "@/lib/step/types";

const SAVE_DELAY_MS = 400;
const SCALE_STEP = 1.01;

/**
 * Overlay Align (SPEC §6.1). While `active`: arrows nudge 1 design px (Shift = 10), `+`/`-` scale by 1 %, Esc/Enter
 * leave; the Align panel's buttons and fields do the same. Changes show at once and are saved per build shot after a short pause (last write wins); a failed save
 * reverts and says so.
 */
export function useOverlayAlign({
  slug,
  screenKey,
  shot,
  frame,
  enabled,
  onSaved,
}: {
  slug: string;
  screenKey: string;
  shot: StepBuildShot | null;
  frame: { width: number; height: number };
  /** Overlay shown and writable. Leaving it ends Align. */
  enabled: boolean;
  onSaved: (shot: StepBuildShot) => void;
}) {
  const [activeFor, setActiveFor] = useState<string | null>(null);
  // Leaving Overlay (or a read-only layout) ends Align.
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    if (!enabled) setActiveFor(null);
  }
  const [local, setLocal] = useState<{ id: string; t: OverlayTransform } | null>(null);
  const timer = useRef<number | null>(null);
  const shotId = shot?.id ?? null;
  const active = enabled && shotId !== null && activeFor === shotId;
  const saved = shot?.overlay ?? IDENTITY;
  const transform = local && local.id === shotId ? local.t : saved;

  const save = useCallback(
    (id: string, t: OverlayTransform) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        requestJson<{ buildShot: StepBuildShot }>("PATCH", `/api/p/${slug}/s/${encodeURIComponent(screenKey)}/build-shots/${id}`, {
          overlay: isIdentity(t) ? null : t,
        })
          .then((res) => {
            onSaved(res.buildShot);
            setLocal((cur) => (cur && cur.id === id && cur.t === t ? null : cur));
          })
          .catch((err: unknown) => {
            setLocal((cur) => (cur && cur.id === id ? null : cur));
            toast.error(err instanceof Error && err.message ? `Couldn't save the alignment: ${err.message}` : "Couldn't save the alignment. Try again.");
          });
      }, SAVE_DELAY_MS);
    },
    [onSaved, screenKey, slug],
  );

  // A pending save still goes out when the screen changes; only unmount drops it.
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const change = useCallback(
    (next: OverlayTransform) => {
      if (!shotId) return;
      const t = clampOverlay(next, frame);
      setLocal({ id: shotId, t });
      save(shotId, t);
    },
    [frame, save, shotId],
  );

  const reset = useCallback(() => change(IDENTITY), [change]);
  const setActive = useCallback((on: boolean) => setActiveFor(on ? shotId : null), [shotId]);

  // Buttons and keys share these; they read the latest transform so quick repeats add up.
  const latest = useRef({ transform, change, shot, frame });
  useEffect(() => {
    latest.current = { transform, change, shot, frame };
  });
  /** Moves the shot by design px. */
  const move = useCallback((dx: number, dy: number) => {
    const { transform: t, change: set, frame: f } = latest.current;
    const next = nudge(t, dx, dy, f);
    latest.current = { ...latest.current, transform: next };
    set(next);
  }, []);
  /** Scales by 1 % up (1) or down (-1), around the shot's centre. */
  const scaleStep = useCallback((dir: 1 | -1) => {
    const { transform: t, change: set, shot: s, frame: f } = latest.current;
    if (!s) return;
    const next = scaleAboutCentre(t, dir === 1 ? t.scale * SCALE_STEP : t.scale / SCALE_STEP, f, s);
    latest.current = { ...latest.current, transform: next };
    set(next);
  }, []);

  // Keys win over the step's (← → screens, + − zoom) while Align is on: capture phase on the window.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      if (!latest.current.shot) return;
      const step = e.shiftKey ? 10 : 1;
      let handled = true;
      switch (e.key) {
        case "ArrowLeft":
          move(-step, 0);
          break;
        case "ArrowRight":
          move(step, 0);
          break;
        case "ArrowUp":
          move(0, -step);
          break;
        case "ArrowDown":
          move(0, step);
          break;
        case "+":
        case "=":
          scaleStep(1);
          break;
        case "-":
        case "_":
          scaleStep(-1);
          break;
        case "Escape":
        case "Enter":
          setActiveFor(null);
          break;
        default:
          handled = false;
      }
      if (!handled) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [active, move, scaleStep]);

  return { active, setActive, transform, change, move, scaleStep, reset, canReset: !isIdentity(transform), available: shotId !== null } as const;
}

export type OverlayAlign = ReturnType<typeof useOverlayAlign>;
