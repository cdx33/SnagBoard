import "server-only";
import { and, desc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { EventType } from "@shared/constants";
import { resolveSince, changedSince } from "@/lib/claude/changes-since";
import { ACTIVITY_MAX_LINES } from "@/lib/claude/activity";
import type { ClaudeOptions } from "@/lib/claude/options";
import type { ClaudeActivity, ClaudeDataset } from "@/lib/claude/types";
import type { ExportFilter, ExportShot } from "@/lib/exports/types";
import { getDb } from "../db";
import { buildShots, events, issues, projects, screens, type Project } from "../db/schema";
import { loadExportData } from "../exports/data";
import { listProjectFeatures } from "../services/features";
import { computeFeatureStats, loadStatsRows, roundStarts, statsFromRows } from "../stats";

/** Loads an Export for Claude / live link dataset (SPEC §9.2). */

export const LIVE_ACTIVITY_DAYS = 7;

/** Whether the scope narrows nothing but status (then every screen event belongs in the activity). */
function unfiltered(f: ExportFilter & { screen?: string }): boolean {
  return (
    !f.screen && !f.severity && !f.type && !f.category && !f.round && !f.source && f.hasJira === null && !f.platform && !f.assignee && !f.feature && !f.numbers
  );
}

/** Issue numbers created since `at` or with any event since `at` (live, non-deleted issues). */
export async function changedNumbersSince(projectId: string, at: Date): Promise<number[]> {
  const db = getDb();
  const [created, touched] = await Promise.all([
    db
      .select({ number: issues.number, createdAt: issues.createdAt })
      .from(issues)
      .where(and(eq(issues.projectId, projectId), isNull(issues.deletedAt), gte(issues.createdAt, at))),
    db
      .selectDistinct({ issue: issues.number })
      .from(events)
      .innerJoin(issues, eq(issues.id, events.issueId))
      .where(and(eq(events.projectId, projectId), gte(events.createdAt, at), isNull(issues.deletedAt))),
  ]);
  return changedSince(created, touched.map((e) => ({ issue: e.issue, at })), at);
}

/** Activity lines (newest first) of the issues in scope, project events and the scope's screens. */
export async function listActivity(
  projectId: string,
  opts: { since: Date | null; numbers: readonly number[] | "all"; screenKeys: readonly string[] | null; limit?: number },
): Promise<{ list: ClaudeActivity[]; truncated: boolean }> {
  const limit = opts.limit ?? ACTIVITY_MAX_LINES;
  const scope: SQL[] = [];
  if (opts.numbers === "all") scope.push(sql`true`);
  else if (opts.numbers.length > 0) scope.push(inArray(issues.number, [...opts.numbers]));
  const screenEvents = opts.screenKeys === null ? sql`true` : opts.screenKeys.length > 0 ? inArray(screens.key, [...opts.screenKeys]) : sql`false`;
  scope.push(and(isNull(events.issueId), or(isNull(events.screenId), screenEvents))!);
  const rows = await getDb()
    .select({
      at: events.createdAt,
      by: events.by,
      type: events.type,
      data: events.data,
      issue: issues.number,
      screenKey: screens.key,
      screenName: screens.displayName,
    })
    .from(events)
    .leftJoin(issues, eq(issues.id, events.issueId))
    .leftJoin(screens, eq(screens.id, events.screenId))
    .where(and(eq(events.projectId, projectId), opts.since ? gte(events.createdAt, opts.since) : undefined, or(...scope)))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(limit + 1);
  return {
    truncated: rows.length > limit,
    list: rows.slice(0, limit).map((r) => ({
      at: r.at.toISOString(),
      by: r.by,
      type: r.type as EventType,
      data: r.data ?? null,
      issue: r.issue,
      screenKey: r.screenKey,
      screenName: r.screenName,
    })),
  };
}

export async function loadClaudeData(
  project: Project,
  filter: ExportFilter & { screen?: string },
  options: ClaudeOptions,
  opts: { appUrl: string; live: boolean; hub?: { activitySince: Date | null; activityLimit?: number; only?: ReadonlySet<number> | null } },
): Promise<ClaudeDataset> {
  const [starts, rows, features] = await Promise.all([roundStarts(project), loadStatsRows(project), listProjectFeatures(project)]);
  const { since, note } = opts.live ? { since: null, note: null } : resolveSince(options, { lastClaudeExportAt: project.lastClaudeExportAt, roundStarts: starts });
  const only = opts.hub?.only ?? (since ? new Set(await changedNumbersSince(project.id, new Date(since.at))) : null);
  const data = await loadExportData(project, filter, { appUrl: opts.appUrl, specs: true, only, preloaded: { rows, features } });
  const stats = statsFromRows(project, rows);

  const activitySince = opts.hub
    ? opts.hub.activitySince
    : opts.live
      ? new Date(data.exportedAt.getTime() - LIVE_ACTIVITY_DAYS * 24 * 3600 * 1000)
      : since
        ? new Date(since.at)
        : null;
  const all = unfiltered(filter) && !only;
  const activity = await listActivity(project.id, {
    since: activitySince,
    numbers: data.issues.map((i) => i.number),
    screenKeys: all ? null : [...new Set(data.issues.map((i) => i.screenKey))],
    ...(opts.hub?.activityLimit ? { limit: opts.hub.activityLimit } : {}),
  });

  const featureIndex = new Map([...features.features, ...features.options].map((f) => [f.id, { id: f.id, key: f.key, name: f.name, kind: f.kind }]));
  return {
    data,
    options: opts.hub ? { mode: "full", since: null, cards: true, screens: false } : opts.live ? { mode: "compact", since: null, cards: true, screens: false } : options,
    live: opts.live || Boolean(opts.hub),
    ...(opts.hub ? { hub: true } : {}),
    since,
    note,
    lastClaudeExportAt: project.lastClaudeExportAt?.toISOString() ?? null,
    stats,
    featureStats: computeFeatureStats(features.features, stats.platforms),
    featureIndex: [...featureIndex.values()],
    activity: activity.list,
    activitySince: activitySince?.toISOString() ?? null,
    activityTruncated: activity.truncated,
  };
}

/** Older build shots some build issues sit on (cards draw them on that shot). */
export async function shotsById(ids: readonly string[]): Promise<Map<string, ExportShot>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb().select().from(buildShots).where(inArray(buildShots.id, [...ids]));
  return new Map(
    rows.map((b) => [
      b.id,
      { id: b.id, platform: b.platform, url: b.url, width: b.width, height: b.height, round: b.round, uploadedBy: b.uploadedBy, createdAt: b.createdAt.toISOString(), overlay: b.overlay ?? null },
    ]),
  );
}

/** Records that a Claude ZIP was made (SPEC §9.2); archived projects stay untouched. Doesn't bump the project version. */
export async function markClaudeExport(project: Project, at: Date): Promise<void> {
  if (project.status === "archived") return;
  await getDb().update(projects).set({ lastClaudeExportAt: at }).where(eq(projects.id, project.id));
}
