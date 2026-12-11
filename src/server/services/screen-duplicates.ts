import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { PLATFORMS, type Platform } from "@shared/constants";
import type { PlatformState } from "@/lib/issues/platforms";
import { rankDuplicateCandidates, type DuplicateCandidates, type HiddenScreen, type MarkDuplicateResult } from "@/lib/step/duplicates";
import { getDb } from "../db";
import { buildShots, categories, events, issues, screens, type Project } from "../db/schema";
import { ApiError } from "../http";
import { remeasureLater } from "../visual-facts";
import { maybeCompleteFirstPass, requireScreen } from "./steps";

/** Mark screen as duplicate / Unhide (SPEC §6.3). A hidden screen keeps its rows; `duplicateOf` holds the original's key. */

type ScreenRow = typeof screens.$inferSelect;
const ref = (s: Pick<ScreenRow, "key" | "displayName">) => ({ key: s.key, name: s.displayName });

/** One moved issue, as logged on `screen_duplicate_marked` (enough to move it back on Undo). */
interface MovedIssue {
  id: string;
  number: number;
  /** The issue's version right after the move: Undo moves back only issues still at it. */
  version: number;
  from: { buildShotId: string | null; platformState: PlatformState };
}


async function liveScreen(projectId: string, key: string): Promise<ScreenRow | null> {
  const [row] = await getDb()
    .select()
    .from(screens)
    .where(and(eq(screens.projectId, projectId), eq(screens.key, key), isNull(screens.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** The newest live build shot per platform of a screen. */
async function currentShots(screenId: string): Promise<Partial<Record<Platform, string>>> {
  const rows = await getDb()
    .selectDistinctOn([buildShots.platform], { id: buildShots.id, platform: buildShots.platform })
    .from(buildShots)
    .where(and(eq(buildShots.screenId, screenId), isNull(buildShots.deletedAt)))
    .orderBy(buildShots.platform, desc(buildShots.createdAt));
  return Object.fromEntries(rows.map((r) => [r.platform, r.id]));
}

/** Rules (SPEC §6.3): the original exists, isn't hidden or the screen itself; a screen with hidden duplicates can't be hidden. */
async function checkMark(project: Project, dup: ScreenRow, originalKey: string): Promise<ScreenRow> {
  if (dup.duplicateOf) throw new ApiError("conflict", "This screen is already hidden as a duplicate. Unhide it first.");
  if (originalKey === dup.key) throw new ApiError("bad_request", "Pick another screen as the original.");
  const original = await liveScreen(project.id, originalKey);
  if (!original) throw new ApiError("not_found", "The original screen doesn't exist (any more).");
  if (original.duplicateOf) throw new ApiError("bad_request", `${original.displayName} is hidden as a duplicate itself. Pick its original instead.`);
  const [child] = await getDb()
    .select({ name: screens.displayName })
    .from(screens)
    .where(and(eq(screens.projectId, project.id), eq(screens.duplicateOf, dup.key), isNull(screens.deletedAt)))
    .limit(1);
  if (child) throw new ApiError("bad_request", `${child.name} is hidden as a duplicate of this screen. Unhide it or mark it against another screen first.`);
  return original;
}

/**
 * Hides `key` as a duplicate of `original`. With `moveIssues`, its live issues move to the original at the same
 * relative positions (number, history and replies kept); build-side ones go onto the original's current shot per
 * platform, or onto a copy of the duplicate's shot when the original has none there. One batch; events logged.
 */
export async function markScreenDuplicate(
  project: Project,
  key: string,
  input: { original: string; note: string | null; moveIssues: boolean },
  by: string | null,
): Promise<MarkDuplicateResult> {
  const dup = await requireScreen(project.id, key);
  const original = await checkMark(project, dup, input.original);
  const db = getDb();
  const live = await db
    .select({ id: issues.id, number: issues.number, target: issues.target, buildShotId: issues.buildShotId, platformState: issues.platformState, version: issues.version })
    .from(issues)
    .where(and(eq(issues.screenId, dup.id), isNull(issues.deletedAt)))
    .orderBy(asc(issues.number));
  const moving = input.moveIssues ? live : [];

  // Shots the moving issues sit on, mapped onto the original: its current shot per platform, else a copy.
  const used = new Set<string>();
  for (const i of moving) {
    if (i.buildShotId) used.add(i.buildShotId);
    for (const p of PLATFORMS) {
      const s = (i.platformState as PlatformState)[p]?.place?.buildShotId;
      if (s) used.add(s);
    }
  }
  const usedRows = used.size ? await db.select().from(buildShots).where(inArray(buildShots.id, [...used])) : [];
  const target = await currentShots(original.id);
  const copies: (typeof buildShots.$inferInsert)[] = [];
  const shotMap = new Map<string, string>();
  for (const s of usedRows) {
    const current = target[s.platform];
    if (current) {
      shotMap.set(s.id, current);
      continue;
    }
    const id = randomUUID();
    copies.push({ id, screenId: original.id, platform: s.platform, round: s.round, url: s.url, width: s.width, height: s.height, uploadedBy: s.uploadedBy, overlay: s.overlay, overlayUpdatedAt: s.overlayUpdatedAt, stitch: s.stitch, createdAt: s.createdAt });
    shotMap.set(s.id, id);
  }
  const mapShot = (id: string | null | undefined) => (id ? (shotMap.get(id) ?? id) : null);

  const moved: MovedIssue[] = moving.map((i) => ({
    id: i.id,
    number: i.number,
    version: i.version + 1,
    from: { buildShotId: i.buildShotId, platformState: i.platformState as PlatformState },
  }));
  const batch = [
    db
      .update(screens)
      .set({ duplicateOf: original.key, duplicateNote: input.note, duplicateMarkedAt: sql`now()`, duplicateMarkedBy: by, version: sql`${screens.version} + 1` })
      .where(and(eq(screens.id, dup.id), isNull(screens.duplicateOf))),
    ...(copies.length ? [db.insert(buildShots).values(copies)] : []),
    ...copies.map((c) =>
      db.insert(events).values({
        projectId: project.id,
        screenId: original.id,
        type: "build_shot_added",
        by,
        data: { platform: c.platform, round: c.round, copiedFrom: { screen: ref(dup), buildShotId: [...shotMap].find(([, v]) => v === c.id)?.[0] ?? null } },
      }),
    ),
    ...moving.map((i) => {
      const state = i.platformState as PlatformState;
      const next: PlatformState = {};
      for (const p of PLATFORMS) {
        const e = state[p];
        if (!e) continue;
        next[p] = e.place ? { ...e, place: { ...e.place, buildShotId: mapShot(e.place.buildShotId)! } } : e;
      }
      return db
        .update(issues)
        .set({ screenId: original.id, buildShotId: mapShot(i.buildShotId), platformState: next, visualFacts: null, version: sql`${issues.version} + 1`, updatedAt: sql`now()` })
        .where(eq(issues.id, i.id));
    }),
    ...moving.map((i) =>
      db.insert(events).values({ projectId: project.id, issueId: i.id, screenId: original.id, type: "issue_moved", by, data: { fromScreen: ref(dup), toScreen: ref(original) } }),
    ),
    db.insert(events).values({
      projectId: project.id,
      screenId: dup.id,
      type: "screen_duplicate_marked",
      by,
      data: { original: ref(original), note: input.note, moved, kept: live.length - moving.length, copiedShots: copies.map((c) => c.id) },
    }),
  ] as const;
  const [first, ...rest] = batch;
  await db.batch([first, ...rest]);
  remeasureLater(moving.filter((i) => i.target === "build").map((i) => i.id));
  const done = await maybeCompleteFirstPass(project, by);
  return {
    key: dup.key,
    original: ref(original),
    moved: moving.map((i) => i.number),
    kept: live.length - moving.length,
    copiedShots: copies.length,
    firstPassCompletedAt: done ?? (project.firstPassCompletedAt ? project.firstPassCompletedAt.toISOString() : null),
  };
}

/**
 * Unhide (SPEC §6.3): the screen is back in navigation, counts and exports. Moved issues stay moved, except for the
 * Undo toast (`undoMove`): then issues still unchanged since the move go back, and shots copied for them are removed
 * when nothing else uses them.
 */
export async function unhideScreen(project: Project, key: string, opts: { undoMove: boolean }, by: string | null): Promise<{ key: string; movedBack: number[] }> {
  const dup = await requireScreen(project.id, key);
  if (!dup.duplicateOf) throw new ApiError("not_found", "This screen isn't hidden.");
  const db = getDb();
  const original = await liveScreen(project.id, dup.duplicateOf);
  let movedBack: MovedIssue[] = [];
  let copied: string[] = [];
  if (opts.undoMove && original) {
    const [mark] = await db
      .select({ data: events.data })
      .from(events)
      .where(and(eq(events.screenId, dup.id), eq(events.type, "screen_duplicate_marked")))
      .orderBy(desc(events.createdAt))
      .limit(1);
    const data = (mark?.data ?? {}) as { moved?: MovedIssue[]; copiedShots?: string[] };
    const list = data.moved ?? [];
    copied = data.copiedShots ?? [];
    if (list.length) {
      const now = await db
        .select({ id: issues.id, version: issues.version, screenId: issues.screenId })
        .from(issues)
        .where(and(inArray(issues.id, list.map((m) => m.id)), isNull(issues.deletedAt)));
      const still = new Map(now.map((r) => [r.id, r]));
      movedBack = list.filter((m) => still.get(m.id)?.version === m.version && still.get(m.id)?.screenId === original.id);
    }
  }
  const batch = [
    db
      .update(screens)
      .set({ duplicateOf: null, duplicateNote: null, duplicateMarkedAt: null, duplicateMarkedBy: null, version: sql`${screens.version} + 1` })
      .where(eq(screens.id, dup.id)),
    ...movedBack.map((m) =>
      db
        .update(issues)
        .set({ screenId: dup.id, buildShotId: m.from.buildShotId, platformState: m.from.platformState, visualFacts: null, version: sql`${issues.version} + 1`, updatedAt: sql`now()` })
        .where(eq(issues.id, m.id)),
    ),
    ...movedBack.map((m) =>
      db.insert(events).values({ projectId: project.id, issueId: m.id, screenId: dup.id, type: "issue_moved", by, data: { fromScreen: original ? ref(original) : null, toScreen: ref(dup), undo: true } }),
    ),
    db.insert(events).values({
      projectId: project.id,
      screenId: dup.id,
      type: "screen_duplicate_cleared",
      by,
      data: { original: original ? ref(original) : { key: dup.duplicateOf, name: dup.duplicateOf }, undo: opts.undoMove, movedBack: movedBack.map((m) => m.number) },
    }),
  ] as const;
  const [first, ...rest] = batch;
  await db.batch([first, ...rest]);
  // Shots copied for the move: removed again on Undo when no live issue sits on them.
  if (opts.undoMove && copied.length) {
    await db.execute(sql`
      update ${buildShots} set deleted_at = now()
      where ${inArray(buildShots.id, copied)} and ${buildShots.deletedAt} is null
        and not exists (select 1 from ${issues} where ${issues.deletedAt} is null and (${issues.buildShotId} = ${buildShots.id}
          or ${issues.platformState} -> 'ios' -> 'place' ->> 'buildShotId' = ${buildShots.id}
          or ${issues.platformState} -> 'android' -> 'place' ->> 'buildShotId' = ${buildShots.id}))`);
  }
  remeasureLater(movedBack.map((m) => m.id));
  return { key: dup.key, movedBack: movedBack.map((m) => m.number) };
}


/** The dialog's list: every other visible screen, suggested ones first (SPEC §6.3), with the screen's live issues. */
export async function duplicateCandidates(project: Project, key: string): Promise<DuplicateCandidates> {
  const target = await requireScreen(project.id, key);
  const db = getDb();
  const [rows, cats, own] = await Promise.all([
    db
      .select({
        key: screens.key,
        displayName: screens.displayName,
        figmaName: screens.figmaName,
        stateLabel: screens.stateLabel,
        categoryId: screens.categoryId,
        position: screens.position,
        imageHash: screens.imageHash,
        thumbUrl: screens.thumbUrl,
        thumbW: screens.thumbW,
        thumbH: screens.thumbH,
      })
      .from(screens)
      .where(and(eq(screens.projectId, project.id), isNull(screens.deletedAt), isNull(screens.duplicateOf)))
      .orderBy(asc(screens.position)),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.projectId, project.id)),
    db
      .select({ number: issues.number, elementName: issues.elementName, target: issues.target })
      .from(issues)
      .where(and(eq(issues.screenId, target.id), isNull(issues.deletedAt)))
      .orderBy(asc(issues.number)),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const ranked = rankDuplicateCandidates(target, rows);
  return {
    candidates: ranked.map((s) => ({
      key: s.key,
      displayName: s.displayName,
      stateLabel: s.stateLabel,
      categoryName: catName.get(s.categoryId) ?? "",
      thumbUrl: s.thumbUrl,
      thumbW: s.thumbW,
      thumbH: s.thumbH,
      reason: s.reason,
    })),
    issues: own,
  };
}


/** Hidden duplicate screens of a project, in project order (dashboard card, exports, hub, map). */
export async function listHiddenScreens(projectId: string): Promise<HiddenScreen[]> {
  const db = getDb();
  const rows = await db
    .select({
      key: screens.key,
      displayName: screens.displayName,
      stateLabel: screens.stateLabel,
      thumbUrl: screens.thumbUrl,
      duplicateOf: screens.duplicateOf,
      note: screens.duplicateNote,
      markedAt: screens.duplicateMarkedAt,
      markedBy: screens.duplicateMarkedBy,
      issueCount: sql<number>`(select count(*)::int from ${issues} where ${issues.screenId} = ${screens.id} and ${issues.deletedAt} is null)`,
    })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), isNull(screens.deletedAt), isNotNull(screens.duplicateOf)))
    .orderBy(asc(screens.position));
  if (rows.length === 0) return [];
  const names = await db
    .select({ key: screens.key, name: screens.displayName })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), inArray(screens.key, [...new Set(rows.map((r) => r.duplicateOf!))])));
  const nameOf = new Map(names.map((n) => [n.key, n.name]));
  return rows.map((r) => ({
    key: r.key,
    displayName: r.displayName,
    stateLabel: r.stateLabel,
    thumbUrl: r.thumbUrl,
    duplicateOf: r.duplicateOf!,
    duplicateOfName: nameOf.get(r.duplicateOf!) ?? r.duplicateOf!,
    note: r.note,
    markedAt: r.markedAt ? r.markedAt.toISOString() : null,
    markedBy: r.markedBy,
    issueCount: Number(r.issueCount),
  }));
}
