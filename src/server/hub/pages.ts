import "server-only";
import { buildClaudeJson } from "@/lib/claude/data-json";
import type { ClaudeExport } from "@shared/claude-export-schema";
import { utcStamp } from "@/lib/exports/format";
import type { ExportFilter } from "@/lib/exports/types";
import type { HubBase } from "@/lib/hub/format";
import {
  renderActivityPage,
  renderCataloguePage,
  renderFeaturesPage,
  renderFormatsPage,
  renderGlossaryPage,
  renderIndex,
  renderIssuePage,
  renderIssuesPage,
  renderTaskPage,
  renderTasksPage,
  renderNotesPage,
  renderOverviewPage,
  renderRoundsPage,
  renderRulesPage,
  renderScreenPage,
  type HubPage,
} from "@/lib/hub/pages";
import { ISSUE_STATUSES } from "@shared/constants";
import { changedNumbersSince, listActivity, loadClaudeData, LIVE_ACTIVITY_DAYS } from "../claude/data";
import type { Project } from "../db/schema";
import { loadFeaturesExport } from "../exports/data";
import { parseExportFilter } from "../exports/query";
import { ApiError } from "../http";
import { getIssueTimeline } from "../issue-timeline";
import { getJourney } from "../journey";
import { issueNumberParam, screenKeyParam } from "../route-params";
import { listCatalogue } from "../services/catalogue";
import { listProjectFeatures } from "../services/features";
import { listStepScreens, orderedPlatforms } from "../services/steps";
import { computeFeatureStats, getProjectStats, loadStatsRows, roundStarts, statsFromRows } from "../stats";

/** Claude hub page registry (SPEC §9.3): path → loader + renderer. Unknown paths are 404s. */

export type HubResult = { kind: "page"; page: HubPage } | { kind: "data"; json: ClaudeExport };

const EXPORTABLE = ISSUE_STATUSES.filter((s) => s !== "suggested");
/** Activity lines a hub activity page may list at most (then "older events are left out"). */
const HUB_ACTIVITY_MAX = 3000;

export function hubBase(project: Project, key: string, appUrl: string): HubBase {
  return {
    appUrl,
    key,
    project: { name: project.name, slug: project.slug, round: project.currentRound, platforms: orderedPlatforms(project.platforms), figmaUrl: project.figmaUrl },
    asOf: new Date(),
  };
}

/** `since=2026-12-01` or `since=round-3` → the start and its words. */
export async function parseHubSince(project: Project, value: string | null): Promise<{ at: Date; label: string } | null> {
  if (value === null || value === "") return null;
  const round = /^round-(\d{1,5})$/i.exec(value);
  if (round) {
    const n = Number(round[1]);
    if (n < 1 || n > project.currentRound) throw new ApiError("bad_request", `since: round-1 … round-${project.currentRound}.`);
    const starts = await roundStarts(project);
    return { at: starts[n - 1]!, label: `round ${n} started (${utcStamp(starts[n - 1]!)})` };
  }
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new ApiError("bad_request", "since: a date like 2026-12-01, or round-N.");
  }
  const at = new Date(value);
  return { at, label: utcStamp(at) };
}

function parsePage(value: string | null): number {
  if (value === null || value === "") return 1;
  if (!/^\d{1,4}$/.test(value) || Number(value) < 1) throw new ApiError("bad_request", "page: 1, 2, 3 …");
  return Number(value);
}

/** The query minus paging, as plain params (for the page URLs). */
function keptParams(q: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of q) if (k !== "page" && v !== "") out[k] = v;
  return out;
}

const hubOpts = (appUrl: string, extra: { only?: ReadonlySet<number> | null; activitySince?: Date | null; activityLimit?: number } = {}) => ({
  appUrl,
  live: true,
  hub: { activitySince: extra.activitySince ?? null, activityLimit: extra.activityLimit ?? 1, ...(extra.only !== undefined ? { only: extra.only } : {}) },
});

const NO_FILTER: Omit<ExportFilter, "status"> = {
  severity: null,
  type: null,
  category: null,
  round: null,
  source: null,
  hasJira: null,
  platform: null,
  assignee: null,
  feature: null,
  numbers: null,
};

/** Renders one hub page. `path` has no extension (`issues`, `issue/12`, `guide/rules`, `data`). Null = no such page. */
export async function renderHub(project: Project, key: string, appUrl: string, path: string, q: URLSearchParams): Promise<HubResult | null> {
  const b = hubBase(project, key, appUrl);
  const [head, arg, ...rest] = path.split("/");
  if (rest.length > 0) return null;
  const pageOf = (page: HubPage): HubResult => ({ kind: "page", page });

  switch (head) {
    case "index": {
      if (arg !== undefined) return null;
      const [rows, features, fx] = await Promise.all([loadStatsRows(project), listProjectFeatures(project), loadFeaturesExport(project, appUrl)]);
      const stats = statsFromRows(project, rows);
      const journey = await getJourney(project, { isTeam: false, rows });
      return pageOf(
        renderIndex({
          base: b,
          c: { stats, featureStats: computeFeatureStats(features.features, stats.platforms), data: fx },
          journey,
          firstPassCompletedAt: project.firstPassCompletedAt?.toISOString() ?? null,
        }),
      );
    }
    case "overview": {
      if (arg !== undefined) return null;
      const c = await loadClaudeData(project, { status: ["open"], ...NO_FILTER }, { mode: "full", since: null, cards: true, screens: false }, hubOpts(appUrl));
      return pageOf(renderOverviewPage(b, c));
    }
    case "issues": {
      if (arg !== undefined) return null;
      const filter = parseExportFilter(q);
      const since = await parseHubSince(project, q.get("since"));
      const only = since ? new Set(await changedNumbersSince(project.id, since.at)) : null;
      const c = await loadClaudeData(project, filter, { mode: "full", since: null, cards: true, screens: false }, hubOpts(appUrl, { only }));
      return pageOf(renderIssuesPage({ base: b, c, params: keptParams(q), since, page: parsePage(q.get("page")) }));
    }
    case "issue": {
      if (arg === undefined) return null;
      let n: number;
      try {
        n = issueNumberParam(arg);
      } catch {
        return null;
      }
      const c = await loadClaudeData(project, { status: EXPORTABLE, ...NO_FILTER, numbers: [n] }, { mode: "full", since: null, cards: true, screens: false }, hubOpts(appUrl));
      if (c.data.issues.length === 0) return null;
      return pageOf(renderIssuePage(b, c, await getIssueTimeline(project, n)));
    }
    case "tasks": {
      if (arg !== undefined) return null;
      const filter = parseExportFilter(q);
      const since = await parseHubSince(project, q.get("since"));
      const only = since ? new Set(await changedNumbersSince(project.id, since.at)) : null;
      const c = await loadClaudeData(project, filter, { mode: "full", since: null, cards: false, screens: false }, hubOpts(appUrl, { only }));
      // Handoff tasks leave duplicates out (as Send → fix-with-venn-proposal does).
      const data = { ...c.data, issues: c.data.issues.filter((i) => i.duplicateOf === null) };
      return pageOf(renderTasksPage({ base: b, c: { ...c, data }, params: keptParams(q), since, page: parsePage(q.get("page")) }));
    }
    case "task": {
      if (arg === undefined) return null;
      let n: number;
      try {
        n = issueNumberParam(arg);
      } catch {
        return null;
      }
      const c = await loadClaudeData(project, { status: EXPORTABLE, ...NO_FILTER, numbers: [n] }, { mode: "full", since: null, cards: false, screens: false }, hubOpts(appUrl));
      if (c.data.issues.length === 0) return null;
      return pageOf(renderTaskPage(b, c));
    }
    case "screen": {
      if (arg === undefined) return null;
      let screenKey: string;
      try {
        screenKey = screenKeyParam(arg);
      } catch {
        return null;
      }
      const c = await loadClaudeData(project, { status: EXPORTABLE, ...NO_FILTER, screen: screenKey }, { mode: "full", since: null, cards: true, screens: false }, hubOpts(appUrl));
      const page = renderScreenPage(b, c, screenKey);
      return page ? pageOf(page) : null;
    }
    case "activity": {
      if (arg !== undefined) return null;
      const since = (await parseHubSince(project, q.get("since"))) ?? {
        at: new Date(b.asOf.getTime() - LIVE_ACTIVITY_DAYS * 864e5),
        label: `${utcStamp(new Date(b.asOf.getTime() - LIVE_ACTIVITY_DAYS * 864e5))} (last ${LIVE_ACTIVITY_DAYS} days)`,
      };
      const [activity, features] = await Promise.all([
        listActivity(project.id, { since: since.at, numbers: "all", screenKeys: null, limit: HUB_ACTIVITY_MAX }),
        listProjectFeatures(project),
      ]);
      const featureNames = new Map([...features.features, ...features.options].map((f) => [f.id, f.name]));
      return pageOf(
        renderActivityPage({ base: b, activity: activity.list, truncated: activity.truncated, sinceLabel: since.label, featureNames, params: keptParams(q), page: parsePage(q.get("page")) }),
      );
    }
    case "notes": {
      if (arg !== undefined) return null;
      return pageOf(renderNotesPage(b, await loadFeaturesExport(project, appUrl)));
    }
    case "features": {
      if (arg !== undefined) return null;
      return pageOf(renderFeaturesPage(b, await loadFeaturesExport(project, appUrl)));
    }
    case "rounds": {
      if (arg !== undefined) return null;
      const [stats, starts] = await Promise.all([getProjectStats(project), roundStarts(project)]);
      return pageOf(renderRoundsPage(b, { stats }, starts));
    }
    case "guide": {
      switch (arg) {
        case "rules":
          return pageOf(renderRulesPage(b, { data: await loadFeaturesExport(project, appUrl), live: true }));
        case "glossary":
          return pageOf(renderGlossaryPage(b));
        case "formats": {
          const screens = await listStepScreens(project.id);
          return pageOf(renderFormatsPage(b, screens[0]?.key ?? "101-530"));
        }
        case "catalogue":
          return pageOf(renderCataloguePage(b, await listCatalogue()));
        default:
          return null;
      }
    }
    case "data": {
      if (arg !== undefined) return null;
      const c = await loadClaudeData(
        project,
        { status: ["open"], ...NO_FILTER },
        { mode: "full", since: null, cards: true, screens: false },
        hubOpts(appUrl, { activitySince: new Date(b.asOf.getTime() - LIVE_ACTIVITY_DAYS * 864e5), activityLimit: 500 }),
      );
      return { kind: "data", json: buildClaudeJson(c, undefined, []) };
    }
    default:
      return null;
  }
}
