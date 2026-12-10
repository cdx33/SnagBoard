import "server-only";
import { and, asc, count, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { ISSUE_TYPES, PLATFORMS, SEVERITIES, type IssueStatus, type IssueType, type Platform, type Severity } from "@shared/constants";
import { platformKeys } from "@/lib/issues/platforms";
import { firstLine, isNewThisRound, isNotRechecked, isPersisting, type RoundFields } from "@/lib/issues/rules";
import { FEATURE_STATUSES, statusOn, type FeaturePlatformStates, type FeatureStatus } from "@shared/features";
import type { CategoryStat, FeatureStats, MapPayload, MapScreen, ProjectStats, RecheckSummary, StatCounts, TopScreen } from "@/lib/stats-types";
import { getDb } from "./db";
import { ownNotesCount } from "./services/design-notes";
import { buildShots, categories, events, issues, screens, type Project } from "./db/schema";
import { visibleScreen } from "./services/visible-screen";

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
  /** Original's number when this is a duplicate (SPEC §5): left out of every number. */
  duplicateOf?: number | null;
  assignee?: string | null;
  featureId?: string | null;
}

/** Events of an earlier round (SPEC §9.2 overview "Rounds"): `<issueId>:<platform>` keys. */
export interface PastRoundEvents {
  round: number;
  resolved: readonly string[];
  stillThere: readonly string[];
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
  /** Events of rounds before the current one (missing rounds count 0). */
  pastRounds?: readonly PastRoundEvents[];
}

const SEVERITY_RANK: Record<Severity, number> = { P1: 0, P2: 1, P3: 2 };
const TOP_SCREENS = 10;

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

/** SPEC §5: duplicates are left out of every number. */
const counted = (i: StatsIssue) => i.duplicateOf === null || i.duplicateOf === undefined;

export function computeStats(raw: StatsInput): ProjectStats {
  const input: StatsInput = { ...raw, issues: raw.issues.filter(counted) };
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

  const openByPlatformSeverity: ProjectStats["openByPlatformSeverity"] = {};
  for (const p of platforms) {
    const onP = live.filter((i) => viewOf(i, p)?.status === "open");
    openByPlatformSeverity[p] = Object.fromEntries(SEVERITIES.map((s) => [s, onP.filter((i) => i.severity === s).length])) as Record<Severity, number>;
  }

  const assignees = new Map<string, { name: string | null; open: number }>();
  for (const i of open) {
    const name = i.assignee ?? null;
    const key = name === null ? "" : name.toLowerCase();
    const row = assignees.get(key) ?? { name, open: 0 };
    row.open += 1;
    assignees.set(key, row);
  }
  const byAssignee = [...assignees.values()].sort(
    (a, b) => b.open - a.open || (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name)),
  );

  const features = new Map<string | null, number>();
  for (const i of open) features.set(i.featureId ?? null, (features.get(i.featureId ?? null) ?? 0) + 1);
  const byFeature = [...features].map(([featureId, n]) => ({ featureId, open: n })).sort((a, b) => b.open - a.open);

  const counts = countsFor(input, platforms, resolvedNow);
  const liveIds = new Set(live.map((i) => i.id));
  const distinctOn = (keys: readonly string[]) =>
    new Set(
      keys
        .map((k) => k.split(":") as [string, string])
        .filter(([id, p]) => liveIds.has(id) && platforms.includes(p as Platform))
        .map(([id]) => id),
    ).size;
  const perRound = Array.from({ length: round }, (_, idx) => {
    const r = idx + 1;
    if (r === round) return { round: r, opened: counts.newThisRound, resolved: counts.resolvedThisRound, persisting: counts.persisting };
    const past = input.pastRounds?.find((x) => x.round === r);
    return {
      round: r,
      opened: live.filter((i) => i.roundCreated === r).length,
      resolved: past ? distinctOn(past.resolved) : 0,
      persisting: past ? distinctOn(past.stillThere) : 0,
    };
  });

  const duplicates = raw.issues.filter(
    (i) => !counted(i) && i.status !== "suggested" && i.platforms.some((x) => platforms.includes(x.platform)),
  ).length;

  return {
    round,
    platforms: [...platforms],
    screens: { total: input.screens.length, reviewed, complete: input.screens.filter((s) => platforms.every((p) => s.reviewed[p])).length },
    counts,
    byPlatform,
    bySeverity,
    byType,
    byCategory,
    topScreens,
    recheck,
    duplicates,
    openByPlatformSeverity,
    byAssignee,
    byFeature,
    perRound,
  };
}

// ---------- features (SPEC §8 item 7) ----------

/** Coverage per platform and the features not checked yet; the dashboard card and Export for Claude both use it. */
export function computeFeatureStats(
  features: readonly { id: string; platformState: FeaturePlatformStates }[],
  platforms: readonly Platform[],
): FeatureStats {
  const coverage: FeatureStats["coverage"] = {};
  for (const p of platforms) {
    const byStatus = Object.fromEntries(FEATURE_STATUSES.map((st) => [st, 0])) as Record<FeatureStatus, number>;
    for (const f of features) byStatus[statusOn(f.platformState, p)] += 1;
    coverage[p] = { checked: features.length - byStatus.not_checked, total: features.length, byStatus };
  }
  return {
    total: features.length,
    coverage,
    notChecked: features.filter((f) => platforms.some((p) => statusOn(f.platformState, p) === "not_checked")).map((f) => f.id),
  };
}

// ---------- map (SPEC §7) ----------

export interface MapInput {
  categories: readonly StatsCategory[];
  screens: readonly (StatsScreen & { thumbUrl: string; thumbW: number; thumbH: number; shots: Record<Platform, boolean>; notes?: number })[];
  issues: readonly StatsIssue[];
  /** The platform shown in the step: open counts and lines are for it. */
  platform: Platform;
  /** B17: hidden duplicate screens, collapsed under their original (`of` = its key). */
  hidden?: readonly { key: string; name: string; of: string }[];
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
  for (const i of input.issues.filter(counted)) byScreen.set(i.screenId, [...(byScreen.get(i.screenId) ?? []), i]);
  const catKey = new Map(input.categories.map((c) => [c.id, c.key]));
  const dupsOf = (key: string) => {
    const list = (input.hidden ?? []).filter((h) => h.of === key).map((h) => ({ key: h.key, name: h.name }));
    return list.length ? { dups: list } : {};
  };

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
      counts: Object.fromEntries(
        PLATFORMS.map((q) => {
          const on = (byScreen.get(s.id) ?? []).map((i) => viewOf(i, q)).filter((v): v is RoundFields => v !== null);
          return [q, { open: on.filter((v) => v.status === "open").length, resolved: on.filter((v) => v.status === "resolved").length }];
        }),
      ),
      open: open.length,
      sev: open[0]?.severity ?? null,
      suggested: mine.filter((i) => i.status === "suggested").length,
      lines: open.slice(0, MAP_LINES).map((i) => ({ n: i.number, e: i.elementName, b: firstLine(i.body, LINE_BODY_MAX) })),
      more: Math.max(0, open.length - MAP_LINES),
      els,
      notes: s.notes ?? 0,
      ...dupsOf(s.key),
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

/**
 * When each round began: round 1 at the project's creation, round N at the `round_started` event that moved to it
 * (`data.round`, else the N-1th such event). Index 0 = round 1.
 */
export async function roundStarts(project: Pick<Project, "id" | "createdAt" | "currentRound">): Promise<Date[]> {
  const starts: Date[] = [project.createdAt];
  if (project.currentRound <= 1) return starts;
  const rows = await getDb()
    .select({ at: events.createdAt, data: events.data })
    .from(events)
    .where(and(eq(events.projectId, project.id), eq(events.type, "round_started")))
    .orderBy(asc(events.createdAt));
  rows.forEach((r, idx) => {
    const to = typeof r.data?.round === "number" ? r.data.round : idx + 2;
    if (to >= 2 && to <= project.currentRound) starts[to - 1] = r.at;
  });
  for (let r = 1; r < project.currentRound; r += 1) starts[r] ??= starts[r - 1]!;
  return starts;
}

/** Round the time falls in (1-based) given `roundStarts`. */
export function roundAt(starts: readonly Date[], at: Date): number {
  let r = 1;
  starts.forEach((s, idx) => {
    if (at.getTime() >= s.getTime()) r = idx + 1;
  });
  return r;
}

export async function loadStatsRows(project: Project) {
  const db = getDb();
  const starts = await roundStarts(project);
  const since = starts[starts.length - 1]!;
  const [cats, screenRows, issueRows, shotRows, resolvedEvents, pastEvents] = await Promise.all([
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
        notes: ownNotesCount,
      })
      .from(screens)
      .where(and(eq(screens.projectId, project.id), visibleScreen()))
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
        duplicateOf: issues.duplicateOf,
        assignee: issues.assignee,
        featureId: issues.featureId,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), visibleScreen()))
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
    project.currentRound <= 1
      ? Promise.resolve([] as { issueId: string | null; type: string; platform: string; at: Date }[])
      : db
          .select({ issueId: events.issueId, type: events.type, platform: sql<string>`coalesce(${events.data}->>'platform', 'ios')`, at: events.createdAt })
          .from(events)
          .where(
            and(
              eq(events.projectId, project.id),
              sql`${events.createdAt} < ${since.toISOString()}::timestamptz`,
              or(
                and(eq(events.type, "status_changed"), sql`${events.data}->>'to' = 'resolved'`),
                and(eq(events.type, "issue_edited"), sql`${events.data}->>'recheck' = 'still_there'`),
              ),
            ),
          ),
  ]);

  // Only issues that are still live (and resolved) matter; `computeStats` intersects.
  const liveIds = new Set(issueRows.map((i) => i.id));
  const resolvedThisRound = resolvedEvents.filter((e) => e.issueId !== null && liveIds.has(e.issueId)).map((e) => `${e.issueId}:${e.platform}`);
  const withShot = new Set(shotRows.map((r) => `${r.screenId}:${r.platform}`));
  const statsScreens = screenRows.map(({ reviewedIosAt, reviewedAndroidAt, ...s }) => ({
    ...s,
    notes: Number(s.notes),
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
  const pastRounds: PastRoundEvents[] = Array.from({ length: Math.max(0, project.currentRound - 1) }, (_, idx) => ({
    round: idx + 1,
    resolved: [] as string[],
    stillThere: [] as string[],
  }));
  for (const e of pastEvents) {
    if (e.issueId === null) continue;
    const row = pastRounds[roundAt(starts, e.at) - 1];
    if (!row) continue;
    (e.type === "status_changed" ? (row.resolved as string[]) : (row.stillThere as string[])).push(`${e.issueId}:${e.platform}`);
  }
  return { categories: cats, screens: statsScreens, issues: statsIssues, resolvedThisRound, pastRounds };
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
    pastRounds: rows.pastRounds,
  });
}

export async function getProjectStats(project: Project, only?: Platform | null): Promise<ProjectStats> {
  return statsFromRows(project, await loadStatsRows(project), only);
}

export async function getProjectMap(project: Project, platform: Platform): Promise<MapPayload> {
  const [rows, hidden] = await Promise.all([
    loadStatsRows(project),
    getDb()
      .select({ key: screens.key, name: screens.displayName, of: screens.duplicateOf })
      .from(screens)
      .where(and(eq(screens.projectId, project.id), isNull(screens.deletedAt), isNotNull(screens.duplicateOf)))
      .orderBy(asc(screens.position)),
  ]);
  return {
    ...computeMap({ categories: rows.categories, screens: rows.screens, issues: rows.issues, platform, hidden: hidden.map((h) => ({ key: h.key, name: h.name, of: h.of! })) }),
    platform,
    platforms: statsPlatforms(project),
  };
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
        visibleScreen(),
        isNull(issues.duplicateOf),
        inArray(issues.status, ["open", "resolved", "wont_fix"]),
      ),
    );
  return row?.n ?? 0;
}
