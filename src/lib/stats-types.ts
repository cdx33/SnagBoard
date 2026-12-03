import type { Severity } from "@shared/constants";

/** Dashboard / map / re-check numbers as the API and the pages see them (SPEC §5, §7, §8). Plain JSON. */

export interface StatCounts {
  open: number;
  persisting: number;
  notRechecked: number;
  newThisRound: number;
  resolved: number;
  /** Resolved issues with a `resolved` event in the current round. */
  resolvedThisRound: number;
  wontFix: number;
  suggested: number;
}

export interface CategoryStat {
  key: string;
  name: string;
  open: number;
  resolved: number;
  /** Open + resolved + won't fix (suggestions don't count). */
  total: number;
}

export interface TopScreen {
  key: string;
  displayName: string;
  stateLabel: string | null;
  open: number;
}

/** Re-check progress (SPEC §5/§8): earlier-round issues carried into this round. */
export interface RecheckSummary {
  round: number;
  /** Earlier-round issues still open or fixed in this round. */
  total: number;
  /** Of those: confirmed "Still there" or fixed in this round. */
  done: number;
  /** Screens that still have not-yet-re-checked open issues, in project order. */
  pending: { key: string; count: number }[];
}

export interface ProjectStats {
  round: number;
  screens: { total: number; reviewed: number };
  counts: StatCounts;
  bySeverity: Record<Severity, number>;
  byCategory: CategoryStat[];
  topScreens: TopScreen[];
  recheck: RecheckSummary;
}

// ---------- map (SPEC §7) ----------

export interface MapIssueLine {
  /** Issue number. */
  n: number;
  /** Element name. */
  e: string;
  /** First line of the body, shortened. */
  b: string;
}

export interface MapScreen {
  key: string;
  name: string;
  state: string | null;
  /** Category key. */
  cat: string;
  thumb: string;
  tw: number;
  th: number;
  reviewed: boolean;
  /** Has a current build shot. */
  shot: boolean;
  open: number;
  /** Highest open severity. */
  sev: Severity | null;
  suggested: number;
  /** Up to 3 open issues (worst first). */
  lines: MapIssueLine[];
  /** Open issues not shown in `lines`. */
  more: number;
  /** Element names of this screen's issues (search only). */
  els: string[];
}

export interface MapCategory {
  key: string;
  name: string;
  screens: number;
  open: number;
}

export interface MapPayload {
  categories: MapCategory[];
  screens: MapScreen[];
}
