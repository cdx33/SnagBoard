"use client";

import { useCallback, useSyncExternalStore } from "react";
import { NAME_COOKIE, NAME_STORAGE_KEY } from "@shared/constants";
import { displayNameSchema } from "@shared/display-name";

const listeners = new Set<() => void>();
const ONE_YEAR_S = 365 * 24 * 60 * 60;

function read(): string | null {
  try {
    const value = window.localStorage.getItem(NAME_STORAGE_KEY);
    return value && displayNameSchema.safeParse(value).success ? value : null;
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === NAME_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The reviewer's display name: localStorage `snag:name` + cookie `snag_name` (so the server can
 * read it too). Returns null until set (and during SSR).
 */
export function useDisplayName(): [string | null, (name: string) => void] {
  const name = useSyncExternalStore(subscribe, read, () => null);
  const setName = useCallback((raw: string) => {
    const value = displayNameSchema.parse(raw);
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, value);
    } catch {
      // storage blocked: the cookie still carries the name
    }
    document.cookie = `${NAME_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR_S}; SameSite=Lax`;
    listeners.forEach((l) => l());
  }, []);
  return [name, setName];
}
