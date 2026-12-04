import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { SEVERITIES, type IssueStatus, type Severity } from "@shared/constants";
import { firstLine, isNewThisRound, isNotRechecked, isPersisting } from "@/lib/issues/rules";
import type { CategoryStat, MapPayload, MapScreen, ProjectStats, RecheckSummary, TopScreen } from "@/lib/stats-types";
import { getDb } from "./db";
import { buildShots, categories, events, issues, screens, type Project } from "./db/schema";

/**
 * Every dashboard number, exactly as SPEC §5. `computeStats` is a pure function over rows; the DB
 * wrapper (`loadStatsRows`) feeds it. The dashboard, the map and the re-check mode all use it.
 */

export interface StatsCategory {
  id: string;
  key: string;
  name: string;
}

export interface StatsScreen {
  id: string;
  key: string;
  displayName: string;
  stateLabel: string | null;
  categoryId: string;
  reviewed: boolean;
}

/** Non-deleted issue (any status). */
export interface StatsIssue {
  id: string;
  number: number;
  screenId: string;
  status: IssueStatus;
  severity: Severity;
  roundCreated: number;
  lastConfirmedRound: number | null;
  elementName: string;
  body: string;
}

export interface StatsInput {
  round: number;
  /** In project order. */
  categories: readonly StatsCategory[];
  /** Non-deleted screens in project order. */
  screens: readonly StatsScreen[];
  issues: readonly StatsIssue[];
  /** Ids of issues with a `resolved` status event in the current round. */
  resolvedThisRoundIds: readonly string[];
}

const SEVERITY_RANK: Record<Severity, number> = { P1: 0, P2: 1, P3: 2 };
const TOP_SCREENS = 8;

export function computeStats(input: StatsInput): ProjectStats {
  const { round } = input;
  const live = input.issues.filter((i) => i.status !== "suggested");
  const resolvedThisRound = new Set(input.resolvedThisRoundIds);
  const screenIndex = new Map(input.screens.map((s, i) => [s.id, i]));
  const categoryOf = new Map(input.screens.map((s) => [s.id, s.categoryId]));

  const open = live.filter((i) => i.status === "open");
  const resolved = live.filter((i) => i.status === "resolved");

  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((i) => i.severity === s).length])) as Record<Severity, number>;

  // ---- re-check (SPEC §5): earlier-round issues that are open, or were fixed in this round ----
  const carried = open.filter((i) => i.roundCreated < round);
  const fixedNow = resolved.filter((i) => i.roundCreated < round && resolvedThisRound.has(i.id));
  const pendingCount = new Map<string, number>();
  for (const i of carried) {
    if (isNotRechecked(i, round)) pendingCount.set(i.screenId, (pendingCount.get(i.screenId) ?? 0) + 1);
  }
  const pending: RecheckSummary["pending"] = [...pendingCount]
    .filter(([screenId]) => screenIndex.has(screenId))
    .sort((a, b) => screenIndex.get(a[0])! - screenIndex.get(b[0])!)
    .map(([screenId, count]) => ({ key: input.screens[screenIndex.get(screenId)!]!.key, count }));
  const persisting = carried.filter((i) => isPersisting(i, round)).length;
  const recheck: RecheckSummary = {
    round,
    total: carried.length + fixedNow.length,
    done: persisting + fixedNow.length,
    pending,
  };

  // ---- by category ----
  const byCategory: CategoryStat[] = input.categories
    .filter((c) => input.screens.some((s) => s.categoryId === c.id))
    .map((c) => {
      const mine = live.filter((i) => categoryOf.get(i.screenId) === c.id);
      return {
        key: c.key,
        name: c.name,
        open: mine.filter((i) => i.status === "open").length,
        resolved: mine.filter((i) => i.status === "resolved").length,
        total: mine.length,
      };
    });

  // ---- top screens ----
  const openByScreen = new Map<string, number>();
  for (const i of open) openByScreen.set(i.screenId, (openByScreen.get(i.screenId) ?? 0) + 1);
  const topScreens: TopScreen[] = input.screens
    .filter((s) => (openByScreen.get(s.id) ?? 0) > 0)
    .map((s) => ({ key: s.key, displayName: s.displayName, stateLabel: s.stateLabel, open: openByScreen.get(s.id)! }))
    .sort((a, b) => b.open - a.open) // stable: ties keep project order
    .slice(0, TOP_SCREENS);

  return {
    round,
    screens: { total: input.screens.length, reviewed: input.screens.filter((s) => s.reviewed).length },
    counts: {
      open: open.length,
      persisting,
      notRechecked: open.filter((i) => isNotRechecked(i, round)).length,
      newThisRound: input.issues.filter((i) => isNewThisRound(i, round)).length,
      resolved: resolved.length,
      resolvedThisRound: resolved.filter((i) => resolvedThisRound.has(i.id)).length,
      wontFix: live.filter((i) => i.status === "wont_fix").length,
      suggested: input.issues.filter((i) => i.status === "suggested").length,
    },
    bySeverity,
    byCategory,
    topScreens,
    recheck,
  };
}

// ---------- map (SPEC §7) ----------

export interface MapInput {
  categories: readonly StatsCategory[];
  screens: readonly (StatsScreen & { thumbUrl: string; thumbW: number; thumbH: number; hasBuildShot: boolean })[];
  issues: readonly StatsIssue[];
}

const LINE_BODY_MAX = 70;
const MAP_LINES = 3;

/** One compact row per screen: counts, up to 3 open issue lines, search terms. Suggestions only count in `suggested`. */
export function computeMap(input: MapInput): MapPayload {
  const byScreen = new Map<string, StatsIssue[]>();
  for (const i of input.issues) byScreen.set(i.screenId, [...(byScreen.get(i.screenId) ?? []), i]);
  const catKey = new Map(input.categories.map((c) => [c.id, c.key]));

  const rows: MapScreen[] = input.screens.map((s) => {
    const mine = byScreen.get(s.id) ?? [];
    const open = mine
      .filter((i) => i.status === "open")
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.number - b.number);
    const els = [...new Set(mine.filter((i) => i.status !== "suggested").map((i) => i.elementName))];
    return {
      key: s.key,
      name: s.displayName,
      state: s.stateLabel,
      cat: catKey.get(s.categoryId) ?? "",
      thumb: s.thumbUrl,
      tw: s.thumbW,
      th: s.thumbH,
      reviewed: s.reviewed,
      shot: s.hasBuildShot,
      open: open.length,
      sev: open[0]?.severity ?? null,
      suggested: mine.filter((i) => i.status === "suggested").length,
      lines: open.slice(0, MAP_LINES).map((i) => ({ n: i.number, e: i.elementName, b: firstLine(i.body, LINE_BODY_MAX) })),
      more: Math.max(0, open.length - MAP_LINES),
      els,
    };
  });

  return {
    categories: input.categories
      .map((c) => {
        const mine = rows.filter((r) => r.cat === c.key);
        return { key: c.key, name: c.name, screens: mine.length, open: mine.reduce((n, r) => n + r.open, 0) };
      })
      .filter((c) => c.screens > 0),
    screens: rows,
  };
}

// ---------- DB wrapper ----------

/** When the current round began: the latest `round_started` event, else the project's creation. */
async function roundStart(project: Project): Promise<Date> {
  if (project.currentRound <= 1) return project.createdAt;
  const [row] = await getDb()
    .select({ at: events.createdAt })
    .from(events)
    .where(and(eq(events.projectId, project.id), eq(events.type, "round_started")))
    .orderBy(desc(events.createdAt))
    .limit(1);
  return row?.at ?? project.createdAt;
}

export async function loadStatsRows(project: Project) {
  const db = getDb();
  const since = await roundStart(project);
  const [cats, screenRows, issueRows, shotRows, resolvedEvents] = await Promise.all([
    db
      .select({ id: categories.id, key: categories.key, name: categories.name })
      .from(categories)
      .where(eq(categories.projectId, project.id))
      .orderBy(asc(categories.position)),
    db
      .select({
        id: screens.id,
        key: screens.key,
        displayName: screens.displayName,
        stateLabel: screens.stateLabel,
        categoryId: screens.categoryId,
        reviewedAt: screens.reviewedAt,
        thumbUrl: screens.thumbUrl,
        thumbW: screens.thumbW,
        thumbH: screens.thumbH,
      })
      .from(screens)
      .where(and(eq(screens.projectId, project.id), isNull(screens.deletedAt)))
      .orderBy(asc(screens.position)),
    db
      .select({
        id: issues.id,
        number: issues.number,
        screenId: issues.screenId,
        status: issues.status,
        severity: issues.severity,
        roundCreated: issues.roundCreated,
        lastConfirmedRound: issues.lastConfirmedRound,
        elementName: issues.elementName,
        body: issues.body,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), isNull(screens.deletedAt)))
      .orderBy(asc(issues.number)),
    db
      .selectDistinct({ screenId: buildShots.screenId })
      .from(buildShots)
      .innerJoin(screens, eq(screens.id, buildShots.screenId))
      .where(and(eq(screens.projectId, project.id), isNull(buildShots.deletedAt))),
    db
      .selectDistinct({ issueId: events.issueId })
      .from(events)
      .where(
        and(
          eq(events.projectId, project.id),
          eq(events.type, "status_changed"),
          sql`${events.data}->>'to' = 'resolved'`,
          sql`${events.createdAt} >= ${since.toISOString()}::timestamptz`,
        ),
      ),
  ]);

  // Only issues that are still live (and resolved) matter; `computeStats` intersects.
  const liveIds = new Set(issueRows.map((i) => i.id));
  const resolvedThisRoundIds = resolvedEvents.map((e) => e.issueId).filter((id): id is string => id !== null && liveIds.has(id));
  const withShot = new Set(shotRows.map((r) => r.screenId));
  const statsScreens = screenRows.map((s) => ({ ...s, reviewed: s.reviewedAt !== null, hasBuildShot: withShot.has(s.id) }));
  return { categories: cats, screens: statsScreens, issues: issueRows, resolvedThisRoundIds };
}

export async function getProjectStats(project: Project): Promise<ProjectStats> {
  const rows = await loadStatsRows(project);
  return computeStats({
    round: project.currentRound,
    categories: rows.categories,
    screens: rows.screens,
    issues: rows.issues,
    resolvedThisRoundIds: rows.resolvedThisRoundIds,
  });
}

export async function getProjectMap(project: Project): Promise<MapPayload> {
  const rows = await loadStatsRows(project);
  return computeMap({ categories: rows.categories, screens: rows.screens, issues: rows.issues });
}

/** Number of issues found (not deleted, not suggested): the "N issues found" of the first-pass dialog. */
export async function countFoundIssues(projectId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(issues)
    .innerJoin(screens, eq(screens.id, issues.screenId))
    .where(
      and(
        eq(issues.projectId, projectId),
        isNull(issues.deletedAt),
        isNull(screens.deletedAt),
        inArray(issues.status, ["open", "resolved", "wont_fix"]),
      ),
    );
  return row?.n ?? 0;
}
