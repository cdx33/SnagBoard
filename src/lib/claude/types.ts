import type { EventType, Platform } from "@shared/constants";
import type { FeatureKind } from "@shared/features";
import type { ExportDataset } from "@/lib/exports/types";
import type { FeatureStats, ProjectStats } from "@/lib/stats-types";
import type { ClaudeOptions } from "./options";

/** Everything Export for Claude and the live link render from (SPEC §9.2). Plain data; no DB access. */

/** One event as activity.md shows it. */
export interface ClaudeActivity {
  /** ISO time. */
  at: string;
  by: string | null;
  type: EventType;
  data: Record<string, unknown> | null;
  issue: number | null;
  screenKey: string | null;
  screenName: string | null;
}

export type ClaudeFileKind = "text" | "card" | "screen";

export interface ClaudeFile {
  path: string;
  kind: ClaudeFileKind;
  issue?: number;
  screen?: string;
  platform?: Platform;
  /** 1-based file of a split screen. */
  tile?: number;
}

/** The card of one issue: a file in the ZIP, a URL (live link), or the reason there is none. */
export interface ClaudeCard {
  issue: number;
  platform: Platform | null;
  file: string | null;
  url: string;
  /** Why there is no file (compact P3, cards off); null when there is one or in the live link. */
  none: string | null;
}

export interface ClaudeFeatureRef {
  id: string;
  key: string;
  name: string;
  kind: FeatureKind;
}

export interface ClaudeDataset {
  /** The issues in scope (filter + "changes since"), screens, features — the same dataset as the other exports. */
  data: ExportDataset;
  options: ClaudeOptions;
  /** Live link (claude.md / claude.json) rather than a ZIP. */
  live: boolean;
  /** Claude hub page (`/c/<key>/…`): like live (card URLs, no files) but Full. */
  hub?: boolean;
  /** Start of "changes since" (ISO) with its words, or null. */
  since: { at: string; label: string } | null;
  /** Said in README when the mode couldn't apply (e.g. no earlier Claude export). */
  note: string | null;
  lastClaudeExportAt: string | null;
  /** Whole-project numbers from the stats service (enabled platforms) — the dashboard's numbers. */
  stats: ProjectStats;
  featureStats: FeatureStats;
  featureIndex: ClaudeFeatureRef[];
  activity: ClaudeActivity[];
  /** Start of the activity window (ISO), null = all time. */
  activitySince: string | null;
  /** More events existed than were listed. */
  activityTruncated: boolean;
}
