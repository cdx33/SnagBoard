"use client";

import { useSyncExternalStore } from "react";

/** Whether any Lightbox is open (hover previews stay off meanwhile). */
let openCount = 0;
const listeners = new Set<() => void>();

export function setLightboxOpen(open: boolean) {
  openCount = Math.max(0, openCount + (open ? 1 : -1));
  for (const l of listeners) l();
}

export function isLightboxOpen() {
  return openCount > 0;
}

export function useLightboxOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => openCount > 0,
    () => false,
  );
}
