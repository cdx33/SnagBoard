import "server-only";
import type { BuildShotStitch } from "@/lib/stitch/types";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { PlatformState } from "@/lib/issues/platforms";
import { BUILD_SHOTS_NEEDED, type DuplicateBody, type DuplicateStatus } from "@/lib/duplicate/schemas";
import { projectFilePrefix } from "@/lib/import/schemas";
import { newProjectSlug } from "@shared/slug";
import type { EventType } from "@shared/constants";
import type { VisualFacts } from "@shared/visual-facts";
import { getDb } from "../db";
import { uniqueViolation } from "../db/errors";
import {
  buildShots,
  categories,
  claudeHubs,
  events,
  featureOccurrences,
  issues,
  projectFeatures,
  projects,
  replies,
  screens,
  type CopiedFrom,
  type Project,
} from "../db/schema";
import { ApiError } from "../http";
import { getStorage } from "../storage";
import type { Storage } from "../storage/types";
import { newHubKey } from "./claude-hub";
import { getProjectById } from "./projects";

/**
 * Duplicate project (SPEC §10.1, team only). Two stages:
 *  1. `startDuplicate`: every database row is copied with new ids in ONE atomic batch, into a new project that stays
 *     `importing` (so nobody can open it half-made) with `copiedFrom.progress` set.
 *  2. `continueDuplicate`: the stored files are copied server-side (R2 CopyObject, nothing is downloaded), a time-boxed
 *     batch per call; progress is saved after each batch, so a closed tab or a timeout resumes where it stopped.
 * The copy owns its own files under `projects/<newId>/`, so deleting either project never breaks the other.
 */

const INSERT_CHUNK = 500;
const FILE_CHUNK = 16;
const FILE_CONCURRENCY = 8;
export const COPY_BUDGET_MS = 20_000;

/** Which events follow which option. Anything not listed (e.g. `project_copied`) is always carried over. */
const ISSUE_EVENTS: ReadonlySet<EventType> = new Set([
  "issue_created",
  "issue_edited",
  "issue_moved",
  "status_changed",
  "issue_deleted",
  "issue_restored",
  "reply_added",
  "suggestions_imported",
  "jira_keys_set",
  "proposals_linked",
  "issues_sent",
  "changes_applied",
]);
const PROGRESS_EVENTS: ReadonlySet<EventType> = new Set(["screen_reviewed", "screen_unreviewed", "round_started", "first_pass_completed", "journey_marked"]);

function chunks<T>(list: readonly T[], size = INSERT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function remapper(storage: Storage, fromId: string, toId: string) {
  const from = projectFilePrefix(fromId);
  const to = projectFilePrefix(toId);
  return (url: string): string => {
    const key = storage.keyFromUrl(url);
    return key?.startsWith(from) ? storage.publicUrl(to + key.slice(from.length)) : url;
  };
}

/** Sorted, unique storage keys of a project's own files (the order `continueDuplicate` relies on). */
function ownKeys(storage: Storage, projectId: string, urls: readonly (string | null)[]): string[] {
  const prefix = projectFilePrefix(projectId);
  const keys = new Set<string>();
  for (const url of urls) {
    const key = url ? storage.keyFromUrl(url) : null;
    if (key?.startsWith(prefix)) keys.add(key);
  }
  return [...keys].sort();
}

/** A build shot's files: the image and, when stitched (B18), its parts. */
function shotUrls(b: { url: string; stitch: BuildShotStitch | null }): string[] {
  return [b.url, ...(b.stitch?.parts.map((p) => p.url) ?? [])];
}

async function copyKeys(projectId: string): Promise<string[]> {
  const db = getDb();
  const [shots, screenRows] = await Promise.all([
    db
      .select({ url: buildShots.url, stitch: buildShots.stitch })
      .from(buildShots)
      .innerJoin(screens, eq(buildShots.screenId, screens.id))
      .where(eq(screens.projectId, projectId)),
    db.select({ image: screens.imageUrl, thumb: screens.thumbUrl, annotations: screens.annotationsUrl }).from(screens).where(eq(screens.projectId, projectId)),
  ]);
  return ownKeys(getStorage(), projectId, [...shots.flatMap(shotUrls), ...screenRows.flatMap((s) => [s.image, s.thumb, s.annotations])]);
}

const toStatus = (p: Pick<Project, "id" | "slug" | "name" | "copiedFrom">): DuplicateStatus => {
  const progress = p.copiedFrom?.progress;
  return {
    projectId: p.id,
    slug: p.slug,
    name: p.name,
    done: progress === undefined,
    copied: progress?.copied ?? 0,
    total: progress?.total ?? 0,
    missing: progress?.missing ?? 0,
  };
};

/** Stage 1. Throws 404 / 409 / 422 as ApiError. */
export async function startDuplicate(sourceId: string, body: DuplicateBody, by: string | null): Promise<DuplicateStatus> {
  const source = await getProjectById(sourceId);
  if (!source) throw new ApiError("not_found", "Project not found.");
  if (source.status === "importing") throw new ApiError("conflict", "Finish the import before duplicating this project.");
  const { options } = body;
  if (options.issues && !options.buildShots) throw new ApiError("unprocessable", BUILD_SHOTS_NEEDED);

  const db = getDb();
  const storage = getStorage();
  const newId = randomUUID();
  const remap = remapper(storage, source.id, newId);
  const now = new Date();

  const [categoryRows, screenRows, projectFeatureRows, occurrenceRows, eventRows] = await Promise.all([
    db.select().from(categories).where(eq(categories.projectId, source.id)),
    db.select().from(screens).where(eq(screens.projectId, source.id)),
    options.progress ? db.select().from(projectFeatures).where(eq(projectFeatures.projectId, source.id)) : Promise.resolve([]),
    options.progress ? db.select().from(featureOccurrences).where(eq(featureOccurrences.projectId, source.id)) : Promise.resolve([]),
    db.select().from(events).where(eq(events.projectId, source.id)),
  ]);
  const screenIds = screenRows.map((s) => s.id);
  const shotRows = options.buildShots && screenIds.length > 0 ? await db.select().from(buildShots).where(inArray(buildShots.screenId, screenIds)) : [];
  const issueRows = options.issues ? await db.select().from(issues).where(eq(issues.projectId, source.id)) : [];
  const issueIds = issueRows.map((i) => i.id);
  const replyRows = issueIds.length > 0 ? await db.select().from(replies).where(inArray(replies.issueId, issueIds)) : [];

  const categoryIds = new Map(categoryRows.map((c) => [c.id, randomUUID()]));
  const screenNewIds = new Map(screenRows.map((s) => [s.id, randomUUID()]));
  const shotIds = new Map(shotRows.map((s) => [s.id, randomUUID()]));
  const issueNewIds = new Map(issueRows.map((i) => [i.id, randomUUID()]));
  // Rounds off: everything starts again at round 1, so no row may point past it.
  const round = (n: number) => (options.progress ? n : 1);
  const roundOrNull = (n: number | null | undefined) => (n === null || n === undefined ? n : round(n));

  const screenInserts = screenRows.map((s) => ({
    ...s,
    id: screenNewIds.get(s.id)!,
    projectId: newId,
    categoryId: categoryIds.get(s.categoryId)!,
    imageUrl: remap(s.imageUrl),
    thumbUrl: remap(s.thumbUrl),
    annotationsUrl: s.annotationsUrl ? remap(s.annotationsUrl) : null,
    ...(options.progress ? {} : { reviewedIosAt: null, reviewedIosBy: null, reviewedAndroidAt: null, reviewedAndroidBy: null }),
  }));
  const shotInserts = shotRows.map((b) => ({
    ...b,
    id: shotIds.get(b.id)!,
    screenId: screenNewIds.get(b.screenId)!,
    url: remap(b.url),
    stitch: b.stitch ? { ...b.stitch, parts: b.stitch.parts.map((p) => ({ ...p, url: remap(p.url) })) } : null,
    round: round(b.round),
  }));
  const mapShot = (id: string) => shotIds.get(id) ?? null;
  const issueInserts = issueRows.map((i) => {
    const state: PlatformState = {};
    for (const [platform, entry] of Object.entries(i.platformState) as [keyof PlatformState, NonNullable<PlatformState[keyof PlatformState]>][]) {
      const placeShot = entry.place ? mapShot(entry.place.buildShotId) : null;
      state[platform] = {
        ...entry,
        lastConfirmedRound: roundOrNull(entry.lastConfirmedRound) ?? null,
        ...(entry.resolvedRound !== undefined ? { resolvedRound: roundOrNull(entry.resolvedRound) } : {}),
        // A pin moved onto a build shot that wasn't copied goes back to where it was created.
        place: entry.place && placeShot ? { ...entry.place, buildShotId: placeShot } : null,
      };
    }
    let visualFacts: VisualFacts | null = i.visualFacts;
    if (visualFacts) {
      const next: Record<string, unknown> = { ...visualFacts };
      for (const p of ["ios", "android"] as const) {
        const fact = visualFacts[p];
        if (fact) {
          const shot = mapShot(fact.buildShotId);
          if (shot) next[p] = { ...fact, buildShotId: shot };
          else delete next[p];
        }
      }
      visualFacts = next as VisualFacts;
    }
    return {
      ...i,
      id: issueNewIds.get(i.id)!,
      projectId: newId,
      screenId: screenNewIds.get(i.screenId)!,
      buildShotId: i.buildShotId ? mapShot(i.buildShotId) : null,
      platformState: state,
      roundCreated: round(i.roundCreated),
      lastConfirmedRound: null,
      featureId: options.progress ? i.featureId : null,
      visualFacts,
    };
  });
  const replyInserts = replyRows.map((r) => ({ ...r, id: randomUUID(), issueId: issueNewIds.get(r.issueId)! }));

  const keep = (type: EventType) => (ISSUE_EVENTS.has(type) ? options.issues : PROGRESS_EVENTS.has(type) ? options.progress : type === "build_shot_added" ? options.buildShots : true);
  const eventInserts = eventRows
    .filter((e) => keep(e.type) && (e.issueId === null || issueNewIds.has(e.issueId)))
    .map((e) => ({
      ...e,
      id: randomUUID(),
      projectId: newId,
      issueId: e.issueId ? issueNewIds.get(e.issueId)! : null,
      screenId: e.screenId ? (screenNewIds.get(e.screenId) ?? null) : null,
    }));
  eventInserts.push({
    id: randomUUID(),
    projectId: newId,
    issueId: null,
    screenId: null,
    type: "project_copied",
    by,
    data: { from: { id: source.id, name: source.name, slug: source.slug }, options },
    createdAt: now,
  });

  const featureInserts = projectFeatureRows.map((r) => ({ ...r, id: randomUUID(), projectId: newId }));
  const occurrenceInserts = occurrenceRows.flatMap((o) => {
    const screenId = screenNewIds.get(o.screenId);
    return screenId ? [{ ...o, id: randomUUID(), projectId: newId, screenId }] : [];
  });

  const keys = ownKeys(storage, newId, [...screenInserts.flatMap((s) => [s.imageUrl, s.thumbUrl, s.annotationsUrl]), ...shotInserts.flatMap(shotUrls)]);
  const copiedFrom: CopiedFrom = {
    projectId: source.id,
    name: source.name,
    slug: source.slug,
    packageId: source.packageId,
    at: now.toISOString(),
    options,
    progress: { copied: 0, total: keys.length, missing: 0 },
  };

  const projectRow = {
    id: newId,
    slug: "",
    name: body.name,
    figmaFileKey: source.figmaFileKey,
    figmaFileName: source.figmaFileName,
    figmaRootNodeId: source.figmaRootNodeId,
    figmaUrl: source.figmaUrl,
    packageVersion: source.packageVersion,
    // Unique while copying so it can't clash with an unfinished import of the same package; the real id is put back at the end.
    packageId: `copy:${newId}`,
    device: source.device,
    status: "importing" as const,
    currentRound: round(source.currentRound),
    platforms: source.platforms,
    vennStoreKey: source.vennStoreKey,
    vennCompareStores: source.vennCompareStores,
    lastIssueNumber: options.issues ? source.lastIssueNumber : 0,
    firstPassCompletedAt: options.progress ? source.firstPassCompletedAt : null,
    featureDetection: options.progress ? source.featureDetection : null,
    journey: options.progress ? source.journey : null,
    copiedFrom,
    createdBy: by,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = newProjectSlug();
    try {
      const statements = [
        db.insert(projects).values({ ...projectRow, slug }),
        db.insert(claudeHubs).values({ projectId: newId, key: newHubKey(), enabled: false, keyCreatedAt: now }),
        ...chunks(categoryRows).map((c) => db.insert(categories).values(c.map((r) => ({ ...r, id: categoryIds.get(r.id)!, projectId: newId })))),
        ...chunks(screenInserts).map((c) => db.insert(screens).values(c)),
        ...chunks(shotInserts).map((c) => db.insert(buildShots).values(c)),
        ...chunks(issueInserts).map((c) => db.insert(issues).values(c)),
        ...chunks(replyInserts).map((c) => db.insert(replies).values(c)),
        ...chunks(eventInserts).map((c) => db.insert(events).values(c)),
        ...chunks(featureInserts).map((c) => db.insert(projectFeatures).values(c)),
        ...chunks(occurrenceInserts).map((c) => db.insert(featureOccurrences).values(c)),
      ];
      const [first, ...rest] = statements;
      await db.batch([first!, ...rest]);
      return toStatus({ id: newId, slug, name: body.name, copiedFrom });
    } catch (err) {
      if (uniqueViolation(err) === "projects_slug_uq") continue;
      throw err;
    }
  }
  throw new ApiError("internal", "Could not create the copy. Try again.");
}

/** Stage 2: copies files for up to `budgetMs`, saves progress, and finishes the project when the last file is copied. */
export async function continueDuplicate(projectId: string, budgetMs: number = COPY_BUDGET_MS): Promise<DuplicateStatus> {
  const project = await getProjectById(projectId);
  if (!project || !project.copiedFrom) throw new ApiError("not_found", "Project not found.");
  const from = project.copiedFrom;
  if (!from.progress) return toStatus(project);
  if (project.status !== "importing") throw new ApiError("conflict", "This copy is not in progress.");

  const storage = getStorage();
  const keys = await copyKeys(projectId);
  const srcPrefix = projectFilePrefix(from.projectId);
  const dstPrefix = projectFilePrefix(projectId);
  let { copied, missing } = from.progress;
  const deadline = Date.now() + budgetMs;

  while (copied < keys.length && Date.now() < deadline) {
    const batch = keys.slice(copied, copied + FILE_CHUNK);
    for (const group of chunks(batch, FILE_CONCURRENCY)) {
      const results = await Promise.all(group.map((key) => storage.copy(srcPrefix + key.slice(dstPrefix.length), key)));
      missing += results.filter((ok) => !ok).length;
    }
    copied += batch.length;
    const progress = { copied, total: keys.length, missing };
    await getDb()
      .update(projects)
      .set({ copiedFrom: { ...from, progress } })
      .where(and(eq(projects.id, projectId), eq(projects.status, "importing")));
    from.progress = progress;
  }

  if (copied < keys.length) return toStatus({ ...project, copiedFrom: from });

  const { progress: _done, ...finished } = from;
  void _done;
  const [row] = await getDb()
    .update(projects)
    .set({ status: "ready", packageId: from.packageId, copiedFrom: finished })
    .where(and(eq(projects.id, projectId), eq(projects.status, "importing"), isNull(projects.deletedAt)))
    .returning();
  return { ...toStatus(row ?? { ...project, status: "ready", copiedFrom: finished }), copied: keys.length, total: keys.length, missing };
}
