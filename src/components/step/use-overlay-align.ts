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
 * leave. Changes show at once and are saved per build shot after a short pause (last write wins); a failed save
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

  // Keys win over the step's (← → screens, + − zoom) while Align is on: capture phase on the window.
  const latest = useRef({ transform, change, shot, frame });
  useEffect(() => {
    latest.current = { transform, change, shot, frame };
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const { transform: t, change: set, shot: s, frame: f } = latest.current;
      if (!s) return;
      const step = e.shiftKey ? 10 : 1;
      let handled = true;
      switch (e.key) {
        case "ArrowLeft":
          set(nudge(t, -step, 0, f));
          break;
        case "ArrowRight":
          set(nudge(t, step, 0, f));
          break;
        case "ArrowUp":
          set(nudge(t, 0, -step, f));
          break;
        case "ArrowDown":
          set(nudge(t, 0, step, f));
          break;
        case "+":
        case "=":
          set(scaleAboutCentre(t, t.scale * SCALE_STEP, f, s));
          break;
        case "-":
        case "_":
          set(scaleAboutCentre(t, t.scale / SCALE_STEP, f, s));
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
  }, [active]);

  return { active, setActive, transform, change, reset, canReset: !isIdentity(transform) } as const;
}

export type OverlayAlign = ReturnType<typeof useOverlayAlign>;
