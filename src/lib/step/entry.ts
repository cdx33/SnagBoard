/**
 * Where a project opens (SPEC §6 "Where a project opens"). Pure, so every branch is unit-tested.
 * 1. a remembered screen that still exists → it (resumed)
 * 2. first pass complete → dashboard
 * 3. first screen not reviewed on every enabled platform, else the first screen
 */

export interface EntryScreen {
  key: string;
  /** Reviewed on every enabled platform. */
  reviewed: boolean;
}

export type EntryDecision =
  | { kind: "screen"; key: string; resumed: boolean }
  | { kind: "dashboard" }
  | { kind: "empty" };

export function decideEntry(input: {
  lastKey: string | null | undefined;
  /** Non-deleted screens in project order. */
  screens: readonly EntryScreen[];
  firstPassComplete: boolean;
}): EntryDecision {
  const { lastKey, screens, firstPassComplete } = input;
  if (lastKey && screens.some((s) => s.key === lastKey)) return { kind: "screen", key: lastKey, resumed: true };
  if (firstPassComplete) return { kind: "dashboard" };
  const first = screens.find((s) => !s.reviewed) ?? screens[0];
  return first ? { kind: "screen", key: first.key, resumed: false } : { kind: "empty" };
}
