import type { IssueType, Platform, Severity } from "@shared/constants";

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

/** Re-check progress on one platform (SPEC §5/§8): earlier-round issues carried into this round. */
export interface RecheckSummary {
  round: number;
  platform: Platform;
  /** Earlier-round issues still open or fixed in this round. */
  total: number;
  /** Of those: confirmed "Still there" or fixed in this round. */
  done: number;
  /** Screens that still have not-yet-re-checked open issues, in project order. */
  pending: { key: string; count: number }[];
}

export interface ProjectStats {
  round: number;
  /** Platforms these numbers cover (the enabled ones, or the one the filter picked), UI order. */
  platforms: Platform[];
  /** `reviewed` per platform; `complete` = reviewed on every covered platform. */
  screens: { total: number; reviewed: Partial<Record<Platform, number>>; complete: number };
  /** Project-wide: an issue counts once if it matches on any covered platform (SPEC §5). */
  counts: StatCounts;
  byPlatform: Partial<Record<Platform, StatCounts>>;
  bySeverity: Record<Severity, number>;
  /** Open issues per type (SPEC §8), `none` = untyped. */
  byType: Record<IssueType | "none", number>;
  byCategory: CategoryStat[];
  topScreens: TopScreen[];
  recheck: Partial<Record<Platform, RecheckSummary>>;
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
  /** Reviewed per platform. */
  reviewed: Record<Platform, boolean>;
  /** Has a current build shot, per platform. */
  shot: Record<Platform, boolean>;
  /** Open on the map's platform. */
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
  /** The platform open counts and lines are for. */
  platform: Platform;
  /** Enabled platforms (badges per platform). */
  platforms: Platform[];
  categories: MapCategory[];
  screens: MapScreen[];
}
