import "server-only";
import { buildIssuesOnScreen, remeasureLater } from "../visual-facts";
import { and, asc, count, desc, eq, getTableColumns, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { parseDesignContext, sharedComponentNotes, type DesignContext, type SharedNote } from "@shared/design-context";
import { LIMITS, PLATFORM_LABEL, PLATFORMS, type Platform } from "@shared/constants";
import { stitchLayout, tooTall } from "@/lib/stitch/layout";
import { buildShotPrefix, type AddBuildShotBody, type PatchBuildShotBody } from "@/lib/step/build-shot";
import type { StepBuildShot, StepCategory, StepData, StepProject, StepScreen } from "@/lib/step/types";
import { getStorage } from "../storage";
import { getDb } from "../db";
import { buildShots, categories, events, issues, projects, screens, type Project } from "../db/schema";
import { ApiError } from "../http";
import { countFoundIssues } from "../stats";
import { requirePlatform } from "./platforms";
import { listAssignees } from "./issues";
import { getProjectBySlug } from "./projects";
import { ownNotesCount } from "./design-notes";
import { visibleScreen } from "./visible-screen";

/** Step view data + writes (SPEC §6, B04). */

export const ARCHIVED_MESSAGE = "This project is archived — ask your team to restore it.";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function toStepProject(p: Project): StepProject {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    status: p.status,
    currentRound: p.currentRound,
    firstPassCompletedAt: iso(p.firstPassCompletedAt),
    figmaFileKey: p.figmaFileKey,
    platforms: orderedPlatforms(p.platforms),
    viewportHeight: p.device.viewportHeight,
  };
}

export function orderedPlatforms(list: readonly Platform[]): Platform[] {
  return PLATFORMS.filter((p) => list.includes(p));
}

/** Reviewed columns per platform (SPEC §4). */
const REVIEW = {
  ios: { at: screens.reviewedIosAt, by: screens.reviewedIosBy },
  android: { at: screens.reviewedAndroidAt, by: screens.reviewedAndroidBy },
} as const;

/** SQL: the screen is not reviewed on at least one of `platforms`. */
export function notFullyReviewed(platforms: readonly Platform[]): SQL | undefined {
  return or(...platforms.map((p) => isNull(REVIEW[p].at)));
}

type ScreenRow = typeof screens.$inferSelect;

function reviewSet(p: Platform, reviewed: boolean, by: string | null): Partial<typeof screens.$inferInsert> {
  const at = reviewed ? new Date() : null;
  const who = reviewed ? by : null;
  return p === "ios" ? { reviewedIosAt: at, reviewedIosBy: who } : { reviewedAndroidAt: at, reviewedAndroidBy: who };
}

function reviewOf(s: Pick<ScreenRow, "reviewedIosAt" | "reviewedIosBy" | "reviewedAndroidAt" | "reviewedAndroidBy">, p: Platform) {
  const at = p === "ios" ? s.reviewedIosAt : s.reviewedAndroidAt;
  const by = p === "ios" ? s.reviewedIosBy : s.reviewedAndroidBy;
  return at ? { at: at.toISOString(), by } : null;
}

function toStepShot(b: Omit<typeof buildShots.$inferSelect, "overlayUpdatedAt">): StepBuildShot {
  return {
    id: b.id,
    platform: b.platform,
    url: b.url,
    width: b.width,
    height: b.height,
    round: b.round,
    uploadedBy: b.uploadedBy,
    createdAt: b.createdAt.toISOString(),
    overlay: b.overlay ?? null,
    stitch: b.stitch ?? null,
  };
}

/** A viewable project (not importing) by slug, or a 404/409 ApiError. */
export async function requireViewableProject(slug: string): Promise<Project> {
  const project = await getProjectBySlug(slug);
  if (!project) throw new ApiError("not_found", "Project not found.");
  if (project.status === "importing") throw new ApiError("conflict", "This project is still importing.");
  return project;
}

/** A project that accepts writes: viewable and not archived (archived = read-only, B08 decision). */
export async function requireWritableProject(slug: string): Promise<Project> {
  const project = await requireViewableProject(slug);
  if (project.status === "archived") throw new ApiError("conflict", ARCHIVED_MESSAGE);
  return project;
}

export async function listStepScreens(projectId: string, opts: { hidden?: boolean } = {}): Promise<StepScreen[]> {
  const db = getDb();
  // The design notes stay out (they can be large); only their count travels (map badge, Notes tab).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { designContext, ...cols } = getTableColumns(screens);
  const [rows, shots] = await Promise.all([
    db
      .select({ ...cols, notes: ownNotesCount })
      .from(screens)
      .where(and(eq(screens.projectId, projectId), opts.hidden ? and(isNull(screens.deletedAt), isNotNull(screens.duplicateOf)) : visibleScreen()))
      .orderBy(asc(screens.position)),
    db
      .selectDistinctOn([buildShots.screenId, buildShots.platform], {
        id: buildShots.id,
        screenId: buildShots.screenId,
        platform: buildShots.platform,
        url: buildShots.url,
        width: buildShots.width,
        height: buildShots.height,
        round: buildShots.round,
        uploadedBy: buildShots.uploadedBy,
        createdAt: buildShots.createdAt,
        deletedAt: buildShots.deletedAt,
        overlay: buildShots.overlay,
        stitch: buildShots.stitch,
      })
      .from(buildShots)
      .innerJoin(screens, eq(screens.id, buildShots.screenId))
      .where(and(eq(screens.projectId, projectId), isNull(buildShots.deletedAt)))
      .orderBy(buildShots.screenId, buildShots.platform, desc(buildShots.createdAt)),
  ]);
  const shotBy = new Map(shots.map((s) => [`${s.screenId}:${s.platform}`, toStepShot(s)]));
  // Hidden duplicates name their original (any screen of the project, by key).
  const wanted = [...new Set(rows.flatMap((r) => (r.duplicateOf ? [r.duplicateOf] : [])))];
  const nameByKey = new Map(
    wanted.length
      ? (await db.select({ key: screens.key, name: screens.displayName }).from(screens).where(and(eq(screens.projectId, projectId), inArray(screens.key, wanted)))).map((r) => [r.key, r.name])
      : [],
  );
  const shot = (id: string, p: Platform) => shotBy.get(`${id}:${p}`) ?? null;
  return rows.map((s) => ({
    id: s.id,
    key: s.key,
    categoryId: s.categoryId,
    figmaNodeId: s.figmaNodeId,
    displayName: s.displayName,
    stateLabel: s.stateLabel,
    position: s.position,
    frameW: s.frameW,
    frameH: s.frameH,
    imageUrl: s.imageUrl,
    imageW: s.imageW,
    imageH: s.imageH,
    thumbUrl: s.thumbUrl,
    thumbW: s.thumbW,
    thumbH: s.thumbH,
    annotationsUrl: s.annotationsUrl,
    variantKind: s.variantKind,
    notes: Number(s.notes),
    reviewed: { ios: reviewOf(s, "ios"), android: reviewOf(s, "android") },
    buildShots: { ios: shot(s.id, "ios"), android: shot(s.id, "android") },
    ...(s.duplicateOf
      ? {
          duplicate: {
            of: s.duplicateOf,
            ofName: nameByKey.get(s.duplicateOf) ?? s.duplicateOf,
            note: s.duplicateNote,
            markedAt: s.duplicateMarkedAt ? s.duplicateMarkedAt.toISOString() : null,
            markedBy: s.duplicateMarkedBy,
          },
        }
      : {}),
  }));
}

/** Design notes per screen key (exports, hub, Send to…; SPEC §9). Screens without notes are left out. */
export async function loadDesignContexts(projectId: string, keys?: readonly string[]): Promise<Map<string, DesignContext>> {
  if (keys && keys.length === 0) return new Map();
  const rows = await getDb()
    .select({ key: screens.key, ctx: screens.designContext })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), visibleScreen(), isNotNull(screens.designContext), keys ? inArray(screens.key, [...keys]) : undefined));
  const out = new Map<string, DesignContext>();
  for (const r of rows) {
    const ctx = parseDesignContext(r.ctx);
    if (ctx) out.set(r.key, ctx);
  }
  return out;
}

/** The project's shared component notes (SPEC §1; step Notes tab), in screen order. */
export async function loadSharedNotes(projectId: string): Promise<SharedNote[]> {
  const rows = await getDb()
    .select({ key: screens.key, ctx: screens.designContext })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), visibleScreen(), isNotNull(screens.designContext)))
    .orderBy(asc(screens.position));
  return sharedComponentNotes(rows.map((r) => ({ key: r.key, designContext: parseDesignContext(r.ctx) })));
}

export async function getStepData(project: Project): Promise<StepData> {
  const [cats, list, hidden, assignees] = await Promise.all([
    getDb()
      .select({ id: categories.id, key: categories.key, name: categories.name })
      .from(categories)
      .where(eq(categories.projectId, project.id))
      .orderBy(asc(categories.position)),
    listStepScreens(project.id),
    listStepScreens(project.id, { hidden: true }),
    listAssignees(project.id),
  ]);
  const used = new Set(list.map((s) => s.categoryId));
  const cs: StepCategory[] = cats.filter((c) => used.has(c.id));
  return { project: toStepProject(project), categories: cs, screens: list, hidden, assignees };
}

/** Light entry data for `/p/[slug]`: screen keys + "reviewed on every enabled platform" in order. */
export async function listEntryScreens(project: Pick<Project, "id" | "platforms">): Promise<{ key: string; reviewed: boolean }[]> {
  const rows = await getDb()
    .select({ key: screens.key, open: sql<boolean>`coalesce(${notFullyReviewed(project.platforms)}, false)` })
    .from(screens)
    .where(and(eq(screens.projectId, project.id), visibleScreen()))
    .orderBy(asc(screens.position));
  return rows.map((r) => ({ key: r.key, reviewed: !r.open }));
}

export async function requireScreen(projectId: string, key: string) {
  const [row] = await getDb()
    .select()
    .from(screens)
    .where(and(eq(screens.projectId, projectId), eq(screens.key, key), isNull(screens.deletedAt)))
    .limit(1);
  if (!row) throw new ApiError("not_found", "Screen not found.");
  return row;
}

/** For the upload-URL route: build shots may go to a viewable project's existing screen, on an enabled platform. */
export async function assertBuildShotTarget(slug: string, projectId: string, screenKey: string, platform: Platform): Promise<void> {
  const project = await requireWritableProject(slug);
  if (project.id !== projectId) throw new ApiError("forbidden", "Upload path and project don't match.");
  requirePlatform(project, platform);
  await requireScreen(project.id, screenKey);
}

/** A screen's build shots, newest first; one platform's history when `platform` is given. */
export async function listBuildShots(project: Project, key: string, platform?: Platform | null): Promise<StepBuildShot[]> {
  const screen = await requireScreen(project.id, key);
  const rows = await getDb()
    .select()
    .from(buildShots)
    .where(and(eq(buildShots.screenId, screen.id), isNull(buildShots.deletedAt), platform ? eq(buildShots.platform, platform) : undefined))
    .orderBy(desc(buildShots.createdAt));
  return rows.map(toStepShot);
}

/**
 * A stitched shot (SPEC §6.1 Stitch, B18): its parts are files of this project's build shots (a re-stitch of a shot copied
 * from a duplicate screen reuses parts saved under the other screen's key), and the stitched image has exactly the size
 * the parts and seams give.
 */
function assertStitch(project: Project, body: AddBuildShotBody): void {
  const stitch = body.stitch!;
  const storage = getStorage();
  const prefix = buildShotPrefix(project.id);
  if (!stitch.parts.every((p) => storage.keyFromUrl(p.url)?.startsWith(prefix))) {
    throw new ApiError("unprocessable", "Every stitched screenshot must be a build shot file of this project.");
  }
  if (stitch.width !== body.width) throw new ApiError("unprocessable", "The stitched image's width doesn't match its screenshots.");
  const { height } = stitchLayout(stitch);
  if (tooTall(height)) throw new ApiError("unprocessable", `The stitched image is taller than ${LIMITS.stitchMaxHeight.toLocaleString("en")} px.`);
  if (Math.abs(height - body.height) > 1) throw new ApiError("unprocessable", "The stitched image's height doesn't match its seams.");
}

/** Records an uploaded build shot for one platform (round = current round) and logs `build_shot_added`. */
export async function addBuildShot(project: Project, key: string, body: AddBuildShotBody, by: string | null): Promise<StepBuildShot> {
  const platform = requirePlatform(project, body.platform);
  const screen = await requireScreen(project.id, key);
  if (!getStorage().keyFromUrl(body.url)?.startsWith(`${buildShotPrefix(project.id)}${key}-${platform}-`)) {
    throw new ApiError("unprocessable", `The file URL is not a ${PLATFORM_LABEL[platform]} build shot in this project's storage.`);
  }
  if (body.stitch) assertStitch(project, body);
  const db = getDb();
  const [row] = await db
    .insert(buildShots)
    .values({
      screenId: screen.id,
      platform,
      round: project.currentRound,
      url: body.url,
      width: body.width,
      height: body.height,
      uploadedBy: by,
      stitch: body.stitch ?? null,
    })
    .returning();
  await db.insert(events).values({
    projectId: project.id,
    screenId: screen.id,
    type: "build_shot_added",
    by,
    data: { buildShotId: row!.id, round: project.currentRound, platform },
  });
  // Issues that follow the current shot on this platform now sit on the new one (SPEC §9.4).
  remeasureLater(await buildIssuesOnScreen(screen.id));
  return toStepShot(row!);
}

/**
 * Saves (or resets with null) a build shot's overlay alignment (SPEC §6.1 Align). Last write wins; no event
 * (no event type fits, and it is a view setting). Offsets are capped at twice the frame size.
 */
export async function setBuildShotOverlay(project: Project, key: string, shotId: string, body: PatchBuildShotBody): Promise<StepBuildShot> {
  const screen = await requireScreen(project.id, key);
  const o = body.overlay;
  if (o) {
    const maxX = screen.frameW * LIMITS.overlayMaxOffsetFrames;
    const maxY = screen.frameH * LIMITS.overlayMaxOffsetFrames;
    if (Math.abs(o.dx) > maxX || Math.abs(o.dy) > maxY) throw new ApiError("bad_request", "The build shot is too far off the design.");
  }
  const [row] = await getDb()
    .update(buildShots)
    .set({ overlay: o, overlayUpdatedAt: new Date() })
    .where(and(eq(buildShots.id, shotId), eq(buildShots.screenId, screen.id), isNull(buildShots.deletedAt)))
    .returning();
  if (!row) throw new ApiError("not_found", "That build shot isn't on this screen any more.");
  // The alignment maps build positions to the design, so sizes and offsets change with it (SPEC §9.4).
  remeasureLater(await buildIssuesOnScreen(screen.id));
  return toStepShot(row);
}

export interface SetReviewedResult {
  platform: Platform;
  reviewedAt: string | null;
  reviewedBy: string | null;
  firstPassCompletedAt: string | null;
  /** True only in the call that completed the first pass (drives the one-time dialog). */
  firstPassJustCompleted: boolean;
  /** Issues found so far; set together with `firstPassJustCompleted`. */
  issueCount: number | null;
}

/**
 * Sets the reviewed state of one platform (idempotent: no event when nothing changes). Reviewing the last
 * screen/platform still open completes the first pass once (SPEC §5).
 */
export async function setReviewed(
  project: Project,
  key: string,
  reviewed: boolean,
  wanted: Platform | undefined,
  by: string | null,
): Promise<SetReviewedResult> {
  const platform = requirePlatform(project, wanted);
  const col = REVIEW[platform];
  const screen = await requireScreen(project.id, key);
  const db = getDb();
  const [row] = await db
    .update(screens)
    .set({ ...reviewSet(platform, reviewed, by), version: sql`${screens.version} + 1` })
    .where(and(eq(screens.id, screen.id), reviewed ? isNull(col.at) : isNotNull(col.at)))
    .returning();

  let firstPassCompletedAt = iso(project.firstPassCompletedAt);
  let firstPassJustCompleted = false;
  if (!row) {
    const current = reviewOf(screen, platform);
    return {
      platform,
      reviewedAt: current?.at ?? null,
      reviewedBy: current?.by ?? null,
      firstPassCompletedAt,
      firstPassJustCompleted: false,
      issueCount: null,
    };
  }
  await db.insert(events).values({
    projectId: project.id,
    screenId: screen.id,
    type: reviewed ? "screen_reviewed" : "screen_unreviewed",
    by,
    data: { platform },
  });

  if (reviewed) {
    const done = await maybeCompleteFirstPass(project, by);
    if (done) {
      firstPassCompletedAt = done;
      firstPassJustCompleted = true;
    }
  }
  const now = reviewOf(row, platform);
  return {
    platform,
    reviewedAt: now?.at ?? null,
    reviewedBy: now?.by ?? null,
    firstPassCompletedAt,
    firstPassJustCompleted,
    issueCount: firstPassJustCompleted ? await countFoundIssues(project.id) : null,
  };
}

/**
 * SPEC §5: the first pass is complete when every non-deleted screen is reviewed on every enabled platform.
 * Sets `firstPassCompletedAt` once and logs `first_pass_completed` (`auto`). Returns the time when *this*
 * call completed it, else null.
 */
export async function maybeCompleteFirstPass(project: Project, by: string | null): Promise<string | null> {
  if (project.firstPassCompletedAt) return null;
  const db = getDb();
  const [{ total, unreviewed } = { total: 0, unreviewed: 1 }] = await db
    .select({ total: count(), unreviewed: sql<number>`count(*) filter (where ${notFullyReviewed(project.platforms)})`.mapWith(Number) })
    .from(screens)
    .where(and(eq(screens.projectId, project.id), visibleScreen()));
  if (total === 0 || unreviewed > 0) return null;
  const [done] = await db
    .update(projects)
    .set({ firstPassCompletedAt: sql`now()`, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, project.id), isNull(projects.firstPassCompletedAt)))
    .returning({ at: projects.firstPassCompletedAt });
  if (!done) return null;
  await db.insert(events).values({ projectId: project.id, type: "first_pass_completed", by, data: { auto: true } });
  return iso(done.at);
}

export interface DeleteScreenResult {
  key: string;
  /** Live issues on the screen (any status) that are now hidden with it. */
  issueCount: number;
  firstPassCompletedAt: string | null;
}

/**
 * Team: soft-deletes a screen (SPEC §2 "delete screens"). Its issues stay in the DB but drop out of
 * steps, map, counts and exports with it; undo = `restoreScreen`. Deleting the last unreviewed screen
 * completes the first pass. No event (SPEC §4 has no screen-deleted type).
 */
export async function deleteScreen(project: Project, key: string, by: string | null): Promise<DeleteScreenResult> {
  const screen = await requireScreen(project.id, key);
  const db = getDb();
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(issues)
    .where(and(eq(issues.screenId, screen.id), isNull(issues.deletedAt)));
  const [row] = await db
    .update(screens)
    .set({ deletedAt: sql`now()`, version: sql`${screens.version} + 1` })
    .where(and(eq(screens.id, screen.id), isNull(screens.deletedAt)))
    .returning({ key: screens.key });
  if (!row) throw new ApiError("not_found", "Screen not found.");
  const done = await maybeCompleteFirstPass(project, by);
  return { key: row.key, issueCount: n, firstPassCompletedAt: done ?? iso(project.firstPassCompletedAt) };
}

/** Team: undo of `deleteScreen` (the 8 s toast; also works later through the API). */
export async function restoreScreen(project: Project, key: string): Promise<{ key: string }> {
  const [row] = await getDb()
    .update(screens)
    .set({ deletedAt: null, version: sql`${screens.version} + 1` })
    .where(and(eq(screens.projectId, project.id), eq(screens.key, key), isNotNull(screens.deletedAt)))
    .returning({ key: screens.key });
  if (!row) throw new ApiError("not_found", "No deleted screen with that key.");
  return row;
}
