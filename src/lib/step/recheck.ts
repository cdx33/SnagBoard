/**
 * Re-check navigation (SPEC §8): only screens that still have not-yet-re-checked open issues are
 * visited. The current screen is always skipped as a target, and the walk wraps around.
 */
export function nextPending(
  screenKeys: readonly string[],
  pending: ReadonlySet<string>,
  currentKey: string,
  delta: 1 | -1,
): string | null {
  const n = screenKeys.length;
  const at = screenKeys.indexOf(currentKey);
  if (n === 0) return null;
  // From an unknown screen, start before the first (next) or after the last (previous).
  const start = at >= 0 ? at : delta === 1 ? -1 : n;
  for (let step = 1; step <= n; step++) {
    const key = screenKeys[(((start + delta * step) % n) + n) % n]!;
    if (key !== currentKey && pending.has(key)) return key;
  }
  return null;
}

/** "?recheck=1" for step URLs while the mode is on. */
export const RECHECK_SEARCH = "?recheck=1";
