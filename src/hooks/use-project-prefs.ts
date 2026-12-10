"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import { PLATFORMS, PREFS_STORAGE_PREFIX } from "@shared/constants";
import { REVIEW_ORDERS } from "@/lib/step/review-flow";
import { clampZoom } from "@/lib/step/zoom";

/** Step view preferences, per project, in localStorage (B04 §7). Survive reloads; never shared. */
const prefsSchema = z.object({
  zoom: z.union([z.literal("fit"), z.literal("fit-width"), z.number().transform(clampZoom)]).catch("fit"),
  sync: z.boolean().catch(true),
  overlay: z.boolean().catch(false),
  opacity: z.number().min(0).max(1).catch(0.5),
  difference: z.boolean().catch(false),
  legend: z.boolean().catch(true),
  specsOverlay: z.boolean().catch(false),
  /** Dashed outlines of feature boxes on the design (SPEC §6.1, key F). */
  featureOutlines: z.boolean().catch(false),
  panelOpen: z.boolean().catch(true),
  panelTab: z.enum(["issues", "specs", "notes"]).catch("issues"),
  /** Pins shown on the canvas (SPEC §6.2). Default All: resolved pins stay visible as green ✓. */
  canvasFilter: z.enum(["all", "open", "mine"]).catch("all"),
  /** Side panel Issues list filter. */
  listFilter: z.enum(["open", "all", "mine"]).catch("open"),
  /** Map thumbnail size (SPEC §7: remembered). */
  mapSize: z.enum(["s", "m", "l"]).catch("m"),
  /** The platform shown (SPEC §6.1 toggle); `?platform=` wins. Null = the project's first. */
  platform: z.enum(PLATFORMS).nullable().catch(null),
  /** "Mark reviewed & next" order on two-platform projects (SPEC §6.1). */
  reviewOrder: z.enum(REVIEW_ORDERS).catch("both"),
});
export type StepPrefs = z.infer<typeof prefsSchema>;

export const DEFAULT_PREFS: StepPrefs = prefsSchema.parse({});

const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: StepPrefs }>();

function storageKey(slug: string) {
  return `${PREFS_STORAGE_PREFIX}${slug}`;
}

function readRaw(slug: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(slug));
  } catch {
    return null;
  }
}

function read(slug: string): StepPrefs {
  const raw = readRaw(slug);
  const hit = cache.get(slug);
  if (hit && hit.raw === raw) return hit.value;
  let parsed: unknown = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    parsed = {};
  }
  const value = prefsSchema.parse(typeof parsed === "object" && parsed !== null ? parsed : {});
  cache.set(slug, { raw, value });
  return value;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useProjectPrefs(slug: string): [StepPrefs, (change: Partial<StepPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, () => read(slug), () => DEFAULT_PREFS);
  const update = useCallback(
    (change: Partial<StepPrefs>) => {
      const next = { ...read(slug), ...change };
      const raw = JSON.stringify(next);
      try {
        window.localStorage.setItem(storageKey(slug), raw);
        cache.set(slug, { raw, value: next });
      } catch {
        // storage blocked: keep the change for this page only
        cache.set(slug, { raw: readRaw(slug), value: next });
      }
      listeners.forEach((l) => l());
    },
    [slug],
  );
  return [prefs, update];
}
