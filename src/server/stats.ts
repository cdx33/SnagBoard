import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { ISSUE_TYPES, PLATFORMS, SEVERITIES, type IssueStatus, type IssueType, type Platform, type Severity } from "@shared/constants";
import { platformKeys } from "@/lib/issues/platforms";
import { firstLine, isNewThisRound, isNotRechecked, isPersisting, type RoundFields } from "@/lib/issues/rules";
import type { CategoryStat, MapPayload, MapScreen, ProjectStats, RecheckSummary, StatCounts, TopScreen } from "@/lib/stats-types";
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
  reviewed: Record<Platform, boolean>;
}

/** One platform of an issue (status + last confirmed round there). */
export interface StatsIssuePlatform {
  platform: Platform;
  status: IssueStatus;
  lastConfirmedRound: number | null;
}

/** Non-deleted issue (any status). */
export interface StatsIssue {
  id: string;
  number: number;
  screenId: string;
  status: IssueStatus;
  platforms: readonly StatsIssuePlatform[];
  severity: Severity;
  /** Optional issue type (SPEC §1); missing = none. */
  type?: IssueType | null;
  roundCreated: number;
  elementName: string;
  body: string;
}

export interface StatsInput {
  round: number;
  /** Platforms the numbers cover (enabled ones, or the filter's one). */
  platforms: readonly Platform[];
  /** In project order. */
  categories: readonly StatsCategory[];
  /** Non-deleted screens in project order. */
  screens: readonly StatsScreen[];
  issues: readonly StatsIssue[];
  /** `<issueId>:<platform>` of platforms with a `resolved` status event in the current round. */
  resolvedThisRound: readonly string[];
}

const SEVERITY_RANK: Record<Severity, number> = { P1: 0, P2: 1, P3: 2 };
const TOP_SCREENS = 8;

/** The round view of an issue on one platform (null when it isn't on it). */
export function viewOf(i: StatsIssue, p: Platform): RoundFields | null {
  const e = i.platforms.find((x) => x.platform === p);
  if (!e) return null;
  return { status: i.status === "suggested" ? "suggested" : e.status, roundCreated: i.roundCreated, lastConfirmedRound: e.lastConfirmedRound };
}

/** True when `test` holds for the issue on any of `platforms`. */
function onAny(i: StatsIssue, platforms: readonly Platform[], test: (v: RoundFields, p: Platform) => boolean): boolean {
  return platforms.some((p) => {
    const v = viewOf(i, p);
    return v !== null && test(v, p);
  });
}

function countsFor(input: StatsInput, platforms: readonly Platform[], resolvedNow: ReadonlySet<string>): StatCounts {
  const { round } = input;
  const n = (test: (v: RoundFields, p: Platform, i: StatsIssue) => boolean) =>
    input.issues.filter((i) => onAny(i, platforms, (v, p) => test(v, p, i))).length;
  return {
    open: n((v) => v.status === "open"),
    persisting: n((v) => isPersisting(v, round)),
    notRechecked: n((v) => isNotRechecked(v, round)),
    newThisRound: n((v) => isNewThisRound(v, round)),
    resolved: n((v) => v.status === "resolved"),
    resolvedThisRound: n((v, p, i) => v.status === "resolved" && resolvedNow.has(`${i.id}:${p}`)),
    wontFix: n((v) => v.status === "wont_fix"),
    suggested: n((v) => v.status === "suggested"),
  };
}

function recheckFor(input: StatsInput, p: Platform, resolvedNow: ReadonlySet<string>): RecheckSummary {
  const { round } = input;
  const screenIndex = new Map(input.screens.map((s, i) => [s.id, i]));
  const views = input.issues.flatMap((i) => {
    const v = viewOf(i, p);
    return v ? [{ i, v }] : [];
  });
  const carried = views.filter(({ v }) => v.status === "open" && v.roundCreated < round);
  const fixedNow = views.filter(({ i, v }) => v.status === "resolved" && v.roundCreated < round && resolvedNow.has(`${i.id}:${p}`));
  const pendingCount = new Map<string, number>();
  for (const { i, v } of carried) {
    if (isNotRechecked(v, round)) pendingCount.set(i.screenId, (pendingCount.get(i.screenId) ?? 0) + 1);
  }
  const pending: RecheckSummary["pending"] = [...pendingCount]
    .filter(([screenId]) => screenIndex.has(screenId))
    .sort((a, b) => screenIndex.get(a[0])! - screenIndex.get(b[0])!)
    .map(([screenId, count]) => ({ key: input.screens[screenIndex.get(screenId)!]!.key, count }));
  const persisting = carried.filter(({ v }) => isPersisting(v, round)).length;
  return { round, platform: p, total: carried.length + fixedNow.length, done: persisting + fixedNow.length, pending };
}

export function computeStats(input: StatsInput): ProjectStats {
  const { round, platforms } = input;
  const resolvedNow = new Set(input.resolvedThisRound);
  const categoryOf = new Map(input.screens.map((s) => [s.id, s.categoryId]));
  const has = (status: IssueStatus) => (i: StatsIssue) => onAny(i, platforms, (v) => v.status === status);
  const live = input.issues.filter((i) => i.status !== "suggested" && i.platforms.some((x) => platforms.includes(x.platform)));
  const open = live.filter(has("open"));

  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((i) => i.severity === s).length])) as Record<Severity, number>;

  const byType = Object.fromEntries([...ISSUE_TYPES, "none"].map((t) => [t, 0])) as ProjectStats["byType"];
  for (const i of open) byType[i.type ?? "none"] += 1;

  const byCategory: CategoryStat[] = input.categories
    .filter((c) => input.screens.some((s) => s.categoryId === c.id))
    .map((c) => {
      const mine = live.filter((i) => categoryOf.get(i.screenId) === c.id);
      return { key: c.key, name: c.name, open: mine.filter(has("open")).length, resolved: mine.filter(has("resolved")).length, total: mine.length };
    });

  const openByScreen = new Map<string, number>();
  for (const i of open) openByScreen.set(i.screenId, (openByScreen.get(i.screenId) ?? 0) + 1);
  const topScreens: TopScreen[] = input.screens
    .filter((s) => (openByScreen.get(s.id) ?? 0) > 0)
    .map((s) => ({ key: s.key, displayName: s.displayName, stateLabel: s.stateLabel, open: openByScreen.get(s.id)! }))
    .sort((a, b) => b.open - a.open) // stable: ties keep project order
    .slice(0, TOP_SCREENS);

  const byPlatform: ProjectStats["byPlatform"] = {};
  const recheck: ProjectStats["recheck"] = {};
  const reviewed: ProjectStats["screens"]["reviewed"] = {};
  for (const p of platforms) {
    byPlatform[p] = countsFor(input, [p], resolvedNow);
    recheck[p] = recheckFor(input, p, resolvedNow);
    reviewed[p] = input.screens.filter((s) => s.reviewed[p]).length;
  }

  return {
    round,
    platforms: [...platforms],
    screens: { total: input.screens.length, reviewed, complete: input.screens.filter((s) => platforms.every((p) => s.reviewed[p])).length },
    counts: countsFor(input, platforms, resolvedNow),
    byPlatform,
    bySeverity,
    byType,
    byCategory,
    topScreens,
    recheck,
  };
}

// ---------- map (SPEC §7) ----------

export interface MapInput {
  categories: readonly StatsCategory[];
  screens: readonly (StatsScreen & { thumbUrl: string; thumbW: number; thumbH: number; shots: Record<Platform, boolean> })[];
  issues: readonly StatsIssue[];
  /** The platform shown in the step: open counts and lines are for it. */
  platform: Platform;
}

const LINE_BODY_MAX = 70;
const MAP_LINES = 3;

/**
 * One compact row per screen: counts and up to 3 open issue lines on the shown platform, reviewed / build shot per
 * platform, search terms. Suggestions only count in `suggested`.
 */
export function computeMap(input: MapInput): Pick<MapPayload, "categories" | "screens"> {
  const p = input.platform;
  const byScreen = new Map<string, StatsIssue[]>();
  for (const i of input.issues) byScreen.set(i.screenId, [...(byScreen.get(i.screenId) ?? []), i]);
  const catKey = new Map(input.categories.map((c) => [c.id, c.key]));

  const rows: MapScreen[] = input.screens.map((s) => {
    const mine = (byScreen.get(s.id) ?? []).filter((i) => viewOf(i, p) !== null);
    const open = mine
      .filter((i) => viewOf(i, p)!.status === "open")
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
      shot: s.shots,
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
        reviewedIosAt: screens.reviewedIosAt,
        reviewedAndroidAt: screens.reviewedAndroidAt,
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
        platformState: issues.platformState,
        severity: issues.severity,
        type: issues.type,
        roundCreated: issues.roundCreated,
        elementName: issues.elementName,
        body: issues.body,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), isNull(screens.deletedAt)))
      .orderBy(asc(issues.number)),
    db
      .selectDistinct({ screenId: buildShots.screenId, platform: buildShots.platform })
      .from(buildShots)
      .innerJoin(screens, eq(screens.id, buildShots.screenId))
      .where(and(eq(screens.projectId, project.id), isNull(buildShots.deletedAt))),
    db
      .selectDistinct({ issueId: events.issueId, platform: sql<string>`coalesce(${events.data}->>'platform', 'ios')` })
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
  const resolvedThisRound = resolvedEvents.filter((e) => e.issueId !== null && liveIds.has(e.issueId)).map((e) => `${e.issueId}:${e.platform}`);
  const withShot = new Set(shotRows.map((r) => `${r.screenId}:${r.platform}`));
  const statsScreens = screenRows.map(({ reviewedIosAt, reviewedAndroidAt, ...s }) => ({
    ...s,
    reviewed: { ios: reviewedIosAt !== null, android: reviewedAndroidAt !== null },
    shots: { ios: withShot.has(`${s.id}:ios`), android: withShot.has(`${s.id}:android`) },
  }));
  const statsIssues: StatsIssue[] = issueRows.map(({ platformState, ...i }) => ({
    ...i,
    platforms: platformKeys(platformState).map((p) => ({
      platform: p,
      status: platformState[p]!.status,
      lastConfirmedRound: platformState[p]!.lastConfirmedRound,
    })),
  }));
  return { categories: cats, screens: statsScreens, issues: statsIssues, resolvedThisRound };
}

export type StatsRows = Awaited<ReturnType<typeof loadStatsRows>>;

/** Enabled platforms in UI order, or just `only` when a filter picked one of them. */
export function statsPlatforms(project: Pick<Project, "platforms">, only?: Platform | null): Platform[] {
  const enabled = PLATFORMS.filter((p) => project.platforms.includes(p));
  return only && enabled.includes(only) ? [only] : enabled;
}

export function statsFromRows(project: Project, rows: StatsRows, only?: Platform | null): ProjectStats {
  return computeStats({
    round: project.currentRound,
    platforms: statsPlatforms(project, only),
    categories: rows.categories,
    screens: rows.screens,
    issues: rows.issues,
    resolvedThisRound: rows.resolvedThisRound,
  });
}

export async function getProjectStats(project: Project, only?: Platform | null): Promise<ProjectStats> {
  return statsFromRows(project, await loadStatsRows(project), only);
}

export async function getProjectMap(project: Project, platform: Platform): Promise<MapPayload> {
  const rows = await loadStatsRows(project);
  return { ...computeMap({ categories: rows.categories, screens: rows.screens, issues: rows.issues, platform }), platform, platforms: statsPlatforms(project) };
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
