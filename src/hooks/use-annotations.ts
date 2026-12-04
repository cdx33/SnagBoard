"use client";

import useSWR, { preload } from "swr";
import { annotationsSchema, type Annotations } from "@shared/package-schema";

/** Annotation files are immutable stored JSON (SPEC §4): fetch once, cache, never revalidate. */
async function fetchAnnotations(url: string): Promise<Annotations> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load the specs (${res.status}).`);
  return annotationsSchema.parse(await res.json());
}

export function useAnnotations(url: string | null) {
  return useSWR(url, fetchAnnotations, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    shouldRetryOnError: true,
    errorRetryCount: 2,
  });
}

export function preloadAnnotations(url: string | null): void {
  if (url) void preload(url, fetchAnnotations).catch(() => undefined);
}
