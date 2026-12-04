import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { buildShotPrefix, type AddBuildShotBody } from "@/lib/step/build-shot";
import type { StepBuildShot, StepCategory, StepData, StepProject, StepScreen } from "@/lib/step/types";
import { blobStoreHost, isOwnBlobUrl } from "../blob";
import { getDb } from "../db";
import { buildShots, categories, events, issues, projects, screens, type Project } from "../db/schema";
import { ApiError } from "../http";
import { countFoundIssues } from "../stats";
import { getProjectBySlug } from "./projects";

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
  };
}

function toStepShot(b: typeof buildShots.$inferSelect): StepBuildShot {
  return {
    id: b.id,
    url: b.url,
    width: b.width,
    height: b.height,
    round: b.round,
    uploadedBy: b.uploadedBy,
    createdAt: b.createdAt.toISOString(),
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

export async function listStepScreens(projectId: string): Promise<StepScreen[]> {
  const db = getDb();
  const [rows, shots] = await Promise.all([
    db
      .select()
      .from(screens)
      .where(and(eq(screens.projectId, projectId), isNull(screens.deletedAt)))
      .orderBy(asc(screens.position)),
    db
      .selectDistinctOn([buildShots.screenId], {
        id: buildShots.id,
        screenId: buildShots.screenId,
        url: buildShots.url,
        width: buildShots.width,
        height: buildShots.height,
        round: buildShots.round,
        uploadedBy: buildShots.uploadedBy,
        createdAt: buildShots.createdAt,
        deletedAt: buildShots.deletedAt,
      })
      .from(buildShots)
      .innerJoin(screens, eq(screens.id, buildShots.screenId))
      .where(and(eq(screens.projectId, projectId), isNull(buildShots.deletedAt)))
      .orderBy(buildShots.screenId, desc(buildShots.createdAt)),
  ]);
  const shotBy = new Map(shots.map((s) => [s.screenId, toStepShot(s)]));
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
    reviewedAt: iso(s.reviewedAt),
    reviewedBy: s.reviewedBy,
    buildShot: shotBy.get(s.id) ?? null,
  }));
}

export async function getStepData(project: Project): Promise<StepData> {
  const [cats, list] = await Promise.all([
    getDb()
      .select({ id: categories.id, key: categories.key, name: categories.name })
      .from(categories)
      .where(eq(categories.projectId, project.id))
      .orderBy(asc(categories.position)),
    listStepScreens(project.id),
  ]);
  const used = new Set(list.map((s) => s.categoryId));
  const cs: StepCategory[] = cats.filter((c) => used.has(c.id));
  return { project: toStepProject(project), categories: cs, screens: list };
}

/** Light entry data for `/p/[slug]`: screen keys + reviewed flags in order. */
export async function listEntryScreens(projectId: string): Promise<{ key: string; reviewed: boolean }[]> {
  const rows = await getDb()
    .select({ key: screens.key, reviewedAt: screens.reviewedAt })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), isNull(screens.deletedAt)))
    .orderBy(asc(screens.position));
  return rows.map((r) => ({ key: r.key, reviewed: r.reviewedAt !== null }));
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

/** For the blob token route: build shots may go to a viewable project's existing screen. */
export async function assertBuildShotTarget(slug: string, projectId: string, screenKey: string): Promise<void> {
  const project = await requireWritableProject(slug);
  if (project.id !== projectId) throw new ApiError("forbidden", "Upload path and project don't match.");
  await requireScreen(project.id, screenKey);
}

export async function listBuildShots(project: Project, key: string): Promise<StepBuildShot[]> {
  const screen = await requireScreen(project.id, key);
  const rows = await getDb()
    .select()
    .from(buildShots)
    .where(and(eq(buildShots.screenId, screen.id), isNull(buildShots.deletedAt)))
    .orderBy(desc(buildShots.createdAt));
  return rows.map(toStepShot);
}

/** Records an uploaded build shot (round = current round) and logs `build_shot_added`. */
export async function addBuildShot(project: Project, key: string, body: AddBuildShotBody, by: string | null): Promise<StepBuildShot> {
  const screen = await requireScreen(project.id, key);
  if (!isOwnBlobUrl(body.url, `${buildShotPrefix(project.id)}${key}-`, blobStoreHost())) {
    throw new ApiError("unprocessable", "The file URL is not in this project's storage.");
  }
  const db = getDb();
  const [row] = await db
    .insert(buildShots)
    .values({ screenId: screen.id, round: project.currentRound, url: body.url, width: body.width, height: body.height, uploadedBy: by })
    .returning();
  await db.insert(events).values({
    projectId: project.id,
    screenId: screen.id,
    type: "build_shot_added",
    by,
    data: { buildShotId: row!.id, round: project.currentRound },
  });
  return toStepShot(row!);
}

export interface SetReviewedResult {
  reviewedAt: string | null;
  reviewedBy: string | null;
  firstPassCompletedAt: string | null;
  /** True only in the call that completed the first pass (drives the one-time dialog). */
  firstPassJustCompleted: boolean;
  /** Issues found so far; set together with `firstPassJustCompleted`. */
  issueCount: number | null;
}

/**
 * Sets the reviewed state (idempotent: no event when nothing changes). Reviewing the last unreviewed
 * screen completes the first pass once (SPEC §5).
 */
export async function setReviewed(
  project: Project,
  key: string,
  reviewed: boolean,
  by: string | null,
): Promise<SetReviewedResult> {
  const screen = await requireScreen(project.id, key);
  const db = getDb();
  const [row] = await db
    .update(screens)
    .set({
      reviewedAt: reviewed ? sql`now()` : null,
      reviewedBy: reviewed ? by : null,
      version: sql`${screens.version} + 1`,
    })
    .where(and(eq(screens.id, screen.id), reviewed ? isNull(screens.reviewedAt) : isNotNull(screens.reviewedAt)))
    .returning({ reviewedAt: screens.reviewedAt, reviewedBy: screens.reviewedBy });

  let firstPassCompletedAt = iso(project.firstPassCompletedAt);
  let firstPassJustCompleted = false;
  if (!row) {
    return {
      reviewedAt: iso(screen.reviewedAt),
      reviewedBy: screen.reviewedBy,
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
  });

  if (reviewed) {
    const done = await maybeCompleteFirstPass(project, by);
    if (done) {
      firstPassCompletedAt = done;
      firstPassJustCompleted = true;
    }
  }
  return {
    reviewedAt: iso(row.reviewedAt),
    reviewedBy: row.reviewedBy,
    firstPassCompletedAt,
    firstPassJustCompleted,
    issueCount: firstPassJustCompleted ? await countFoundIssues(project.id) : null,
  };
}

/**
 * SPEC §5: the first pass is complete when every non-deleted screen has `reviewedAt`. Sets
 * `firstPassCompletedAt` once and logs `first_pass_completed` (`auto`). Returns the time when *this*
 * call completed it, else null.
 */
async function maybeCompleteFirstPass(project: Project, by: string | null): Promise<string | null> {
  if (project.firstPassCompletedAt) return null;
  const db = getDb();
  const [{ total, unreviewed } = { total: 0, unreviewed: 1 }] = await db
    .select({ total: count(), unreviewed: sql<number>`count(*) filter (where ${screens.reviewedAt} is null)`.mapWith(Number) })
    .from(screens)
    .where(and(eq(screens.projectId, project.id), isNull(screens.deletedAt)));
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
