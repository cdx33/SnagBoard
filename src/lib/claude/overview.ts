import { ISSUE_TYPES, ISSUE_TYPE_LABEL, PLATFORM_LABEL, SEVERITIES, type Platform } from "@shared/constants";
import { FEATURE_KIND_LABEL, FEATURE_STATUSES, FEATURE_STATUS_LABEL } from "@shared/features";
import { hiddenScreensSection, projectUrl, utcStamp } from "@/lib/exports/format";
import type { StatCounts } from "@/lib/stats-types";
import type { ClaudeDataset } from "./types";

/**
 * overview.md (PACKAGE-FORMAT §5): the project's numbers as tables. Every number comes from `ProjectStats` /
 * `FeatureStats` (src/server/stats.ts) — the same objects the dashboard renders. Pure.
 */

export const OVERVIEW_FORMAT = "snag-claude-overview@1";

export const HEADLINE_ROWS: readonly (readonly [keyof StatCounts, string])[] = [
  ["open", "Open"],
  ["persisting", "Persisting"],
  ["notRechecked", "Not re-checked yet"],
  ["newThisRound", "New this round"],
  ["resolved", "Resolved"],
  ["resolvedThisRound", "Resolved this round"],
  ["wontFix", "Won't fix"],
  ["suggested", "Suggested"],
];

const cell = (v: string | number) => String(v).replace(/\|/g, "\\|").replace(/\s+/g, " ");
function table(head: readonly string[], rows: readonly (readonly (string | number)[])[]): string[] {
  return [`| ${head.map(cell).join(" | ")} |`, `|${head.map((_, i) => (i === 0 ? " --- " : " ---: ")).join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)];
}

type OverviewInput = Pick<ClaudeDataset, "data" | "stats" | "featureStats" | "featureIndex">;

export function renderOverview(c: OverviewInput, opts: { heading?: boolean } = {}): string {
  const { stats, data: d } = c;
  const platforms: Platform[] = stats.platforms;
  const label = (p: Platform) => PLATFORM_LABEL[p];
  const out: string[] = [];
  if (opts.heading !== false) {
    out.push(
      `# Overview — ${d.project.name}`,
      `- Project: ${projectUrl(d)}`,
      `- As of: ${utcStamp(d.exportedAt)} · Round ${stats.round} · Platforms: ${platforms.map(label).join(", ")}`,
      "- Whole project (not narrowed by the export scope). Suggested issues and duplicates are not counted except where named.",
      "",
      `<!-- ${OVERVIEW_FORMAT} -->`,
      "",
    );
  }

  out.push("## Headline", "");
  out.push(
    ...table(
      ["", "All", ...(platforms.length > 1 ? platforms.map(label) : [])],
      HEADLINE_ROWS.map(([k, name]) => [name, stats.counts[k], ...(platforms.length > 1 ? platforms.map((p) => stats.byPlatform[p]?.[k] ?? 0) : [])]),
    ),
    "",
    `Duplicates (not counted): ${stats.duplicates}`,
    "",
    ...hiddenScreensSection(d),
  );

  out.push("## Open by platform × severity", "");
  const sevRows = platforms.map((p) => {
    const s = stats.openByPlatformSeverity[p] ?? { P1: 0, P2: 0, P3: 0 };
    return [label(p), ...SEVERITIES.map((v) => s[v]), SEVERITIES.reduce((n, v) => n + s[v], 0)];
  });
  sevRows.push(["All", ...SEVERITIES.map((v) => stats.bySeverity[v]), SEVERITIES.reduce((n, v) => n + stats.bySeverity[v], 0)]);
  out.push(...table(["Platform", ...SEVERITIES, "Total"], sevRows), "");

  out.push("## Open by category", "");
  out.push(
    ...(stats.byCategory.length ? table(["Category", "Open", "Resolved", "Total"], stats.byCategory.map((r) => [r.name, r.open, r.resolved, r.total])) : ["No issues yet."]),
    "",
  );

  const features = new Map(c.featureIndex.map((f) => [f.id, f]));
  out.push("## Open by feature", "");
  const featureRows = stats.byFeature.map((r) => {
    const f = r.featureId ? features.get(r.featureId) : null;
    return [f ? f.name : r.featureId ? "Unknown feature" : "No feature", f ? FEATURE_KIND_LABEL[f.kind] : "—", r.open];
  });
  out.push(...(featureRows.length ? table(["Feature", "Kind", "Open"], featureRows) : ["No open issues."]), "");

  out.push("## Open by type", "");
  out.push(
    ...table(
      ["Type", "Open"],
      [...ISSUE_TYPES.map((t) => [ISSUE_TYPE_LABEL[t], stats.byType[t]] as const), ["No type", stats.byType.none] as const],
    ),
    "",
  );

  out.push("## Open by assignee", "");
  out.push(...(stats.byAssignee.length ? table(["Assignee", "Open"], stats.byAssignee.map((a) => [a.name ?? "Unassigned", a.open])) : ["No open issues."]), "");

  out.push("## Review progress", "");
  out.push(
    ...table(
      ["Platform", "Reviewed", "Screens"],
      platforms.map((p) => [label(p), stats.screens.reviewed[p] ?? 0, stats.screens.total]),
    ),
    "",
    `Reviewed on every platform: ${stats.screens.complete} / ${stats.screens.total}`,
    "",
  );

  out.push("## Rounds", "");
  out.push(
    ...table(
      ["Round", "Opened", "Resolved", "Persisting"],
      stats.perRound.map((r) => [r.round === stats.round ? `${r.round} (current)` : r.round, r.opened, r.resolved, r.persisting]),
    ),
    "",
  );

  out.push("## Feature coverage", "");
  if (c.featureStats.total === 0) out.push("No features on this project.", "");
  else {
    out.push(
      ...table(
        ["Platform", "Checked", "Total", ...FEATURE_STATUSES.map((s) => FEATURE_STATUS_LABEL[s])],
        platforms.map((p) => {
          const cov = c.featureStats.coverage[p];
          return [label(p), cov?.checked ?? 0, cov?.total ?? c.featureStats.total, ...FEATURE_STATUSES.map((s) => cov?.byStatus[s] ?? 0)];
        }),
      ),
      "",
    );
  }

  out.push("## Top screens by open issues", "");
  out.push(
    ...(stats.topScreens.length
      ? table(
          ["Screen", "Key", "Open"],
          stats.topScreens.slice(0, 10).map((s) => [`${s.displayName}${s.stateLabel ? ` (${s.stateLabel})` : ""}`, s.key, s.open]),
        )
      : ["No open issues."]),
  );
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
