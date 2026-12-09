import type { Platform } from "@shared/constants";

/**
 * Screen status per platform (SPEC §7): open issues win, then "not reviewed", then "all fixed" (reviewed, something was
 * fixed, nothing open), else "reviewed". Duplicates and suggestions don't count. Shown with icon + text, never colour alone.
 */

export const SCREEN_STATUSES = ["not_reviewed", "reviewed", "open", "fixed"] as const;
export type ScreenStatus = (typeof SCREEN_STATUSES)[number];

export const SCREEN_STATUS_LABEL: Readonly<Record<ScreenStatus, string>> = {
  not_reviewed: "Not reviewed",
  reviewed: "Reviewed",
  open: "Has open issues",
  fixed: "All fixed",
};

/** Text mark next to the label (the icon in the UI says the same). */
export const SCREEN_STATUS_MARK: Readonly<Record<ScreenStatus, string>> = {
  not_reviewed: "○",
  reviewed: "✓",
  open: "!",
  fixed: "✓✓",
};

export interface ScreenStatusFacts {
  reviewed: boolean;
  /** Open (non-duplicate, non-suggested) issues on the platform. */
  open: number;
  /** Resolved ones on the platform. */
  resolved: number;
}

export function screenStatus(f: ScreenStatusFacts): ScreenStatus {
  if (f.open > 0) return "open";
  if (!f.reviewed) return "not_reviewed";
  if (f.resolved > 0) return "fixed";
  return "reviewed";
}

/** Per-platform counts as the map payload carries them. */
export type PlatformCounts = Partial<Record<Platform, { open: number; resolved: number }>>;

export function screenStatusOn(s: { reviewed: Record<Platform, boolean>; counts: PlatformCounts }, p: Platform): ScreenStatus {
  const c = s.counts[p] ?? { open: 0, resolved: 0 };
  return screenStatus({ reviewed: s.reviewed[p], open: c.open, resolved: c.resolved });
}
