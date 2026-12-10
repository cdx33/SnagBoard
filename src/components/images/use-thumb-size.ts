"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_THUMB_SIZE, parseThumbSizes, THUMB_PX, THUMBS_STORAGE_KEY, type ThumbGrid, type ThumbSize } from "@/lib/images/sizes";

/** S/M/L per thumbnail grid, remembered per browser (SPEC §11.1). */
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(THUMBS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useThumbSize(grid: ThumbGrid): { size: ThumbSize; px: number; setSize: (size: ThumbSize) => void } {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const size = parseThumbSizes(raw)[grid] ?? DEFAULT_THUMB_SIZE;
  const setSize = useCallback(
    (next: ThumbSize) => {
      try {
        window.localStorage.setItem(THUMBS_STORAGE_KEY, JSON.stringify({ ...parseThumbSizes(readRaw()), [grid]: next }));
      } catch {
        // Storage full or blocked: the size just isn't remembered.
      }
      for (const l of listeners) l();
    },
    [grid],
  );
  return { size, px: THUMB_PX[grid][size], setSize };
}
