import "server-only";
import { annotationsSchema, type Annotations } from "@shared/package-schema";

/** Annotation JSON from storage (public URL), used by exports and feature detection. Null on any failure. */

const ANNOTATION_TIMEOUT_MS = 10_000;
export const ANNOTATION_CONCURRENCY = 6;

export async function fetchAnnotations(url: string): Promise<Annotations | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ANNOTATION_TIMEOUT_MS) });
    if (!res.ok) return null;
    const parsed = annotationsSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Fetches many annotation files, `ANNOTATION_CONCURRENCY` at a time; result keeps the input order. */
export async function fetchManyAnnotations(urls: readonly (string | null)[]): Promise<(Annotations | null)[]> {
  const out: (Annotations | null)[] = new Array(urls.length).fill(null);
  for (let i = 0; i < urls.length; i += ANNOTATION_CONCURRENCY) {
    const batch = urls.slice(i, i + ANNOTATION_CONCURRENCY);
    const got = await Promise.all(batch.map((u) => (u ? fetchAnnotations(u) : Promise.resolve(null))));
    got.forEach((a, j) => (out[i + j] = a));
  }
  return out;
}
