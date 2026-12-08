import type { Platform } from "@shared/constants";
import type { FeaturePlatformStates } from "@shared/features";
import type { ClaudeActivity, ClaudeDataset } from "@/lib/claude/types";
import type { ClaudeOptions } from "@/lib/claude/options";
import type { ExportDataset, ExportIssue } from "@/lib/exports/types";
import { computeFeatureStats, computeStats, type StatsInput, type StatsIssue } from "@/server/stats";
import { dataset } from "./export-fixture";

/** An Export for Claude dataset built on the export fixture; stats come from `computeStats` like the dashboard's. */

const statsIssue = (i: ExportIssue): StatsIssue => ({
  id: `i${i.number}`,
  number: i.number,
  screenId: i.screenKey,
  status: i.status,
  platforms: i.platforms.map((p) => ({ platform: p.platform, status: p.status, lastConfirmedRound: p.lastConfirmedRound })),
  severity: i.severity,
  type: i.type,
  roundCreated: i.roundCreated,
  elementName: i.elementName,
  body: i.body,
  duplicateOf: i.duplicateOf,
  assignee: i.assignee,
  featureId: i.feature?.key ?? null,
});

export function statsInput(d: ExportDataset): StatsInput {
  return {
    round: d.project.currentRound,
    platforms: d.project.platforms,
    categories: d.categories.map((c) => ({ id: c.key, key: c.key, name: c.name })),
    screens: d.screens.map((s) => ({ id: s.key, key: s.key, displayName: s.displayName, stateLabel: s.stateLabel, categoryId: s.categoryKey, reviewed: { ios: s.reviewed.ios ?? false, android: s.reviewed.android ?? false } })),
    issues: d.issues.map(statsIssue),
    resolvedThisRound: ["i12:android"],
    pastRounds: [{ round: 1, resolved: ["i12:android"], stillThere: [] }],
  };
}

export const activity: ClaudeActivity[] = [
  { at: "2026-12-03T14:19:00.000Z", by: "Anna", type: "issue_edited", data: { from: { duplicateOf: null }, to: { duplicateOf: 20 }, source: "claude", batch: "b1", note: "Triage of round 2" }, issue: 21, screenKey: "101-3", screenName: "CART" },
  { at: "2026-12-03T14:18:00.000Z", by: "Anna", type: "changes_applied", data: { source: "claude", batch: "b1", note: "Triage of round 2", changes: [{ number: 21 }], created: [] }, issue: null, screenKey: null, screenName: null },
  { at: "2026-12-03T09:00:00.000Z", by: "Ben", type: "status_changed", data: { from: "open", to: "resolved", platform: "android" }, issue: 12, screenKey: "101-2", screenName: "PDP - DEFAULT" },
  { at: "2026-12-02T10:00:00.000Z", by: "Anna", type: "build_shot_added", data: { platform: "ios", round: 2 }, issue: null, screenKey: "101-2", screenName: "PDP - DEFAULT" },
];

const FEATURES: { id: string; platformState: FeaturePlatformStates }[] = [
  { id: "sale-price", platformState: { ios: { status: "has_issues" }, android: { status: "works" } } },
  { id: "gwp", platformState: { ios: { status: "works" }, android: { status: "not_checked" } } },
];

export function claudeDataset(over: { data?: Partial<ExportDataset>; options?: Partial<ClaudeOptions>; live?: boolean; platforms?: Platform[] } = {}): ClaudeDataset {
  const data = dataset(over.data);
  const stats = computeStats(statsInput(data));
  return {
    data,
    options: { mode: "full", since: null, cards: true, screens: false, ...over.options },
    live: over.live ?? false,
    since: null,
    note: null,
    lastClaudeExportAt: null,
    stats,
    featureStats: computeFeatureStats(FEATURES, stats.platforms),
    featureIndex: [
      { id: "sale-price", key: "sale-price", name: "Sale price", kind: "feature" },
      { id: "gwp", key: "gwp", name: "GWP", kind: "feature" },
    ],
    activity,
    activitySince: null,
    activityTruncated: false,
  };
}
