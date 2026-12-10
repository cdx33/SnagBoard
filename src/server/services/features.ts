import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { PLATFORMS, type Platform } from "@shared/constants";
import { detectProject, type DetectionResult, type UnmappedName } from "@shared/feature-match";
import { AUTO_HAS_ISSUES_FROM, type FeatureStatus } from "@shared/features";
import { parseDesignContext, type DesignContext } from "@shared/design-context";
import { issueProgress, platformKeys, type PlatformState } from "@/lib/issues/platforms";
import { progressChips } from "@/lib/issues/progress-chips";
import type {
  FeatureIssueDto,
  FeatureOccurrenceDto,
  FrameBox,
  ProjectFeatureDto,
  ProjectFeaturesData,
} from "@/lib/features/types";
import { fetchManyAnnotations } from "../annotations";
import { getDb } from "../db";
import {
  featureCatalogue,
  featureOccurrences,
  issues,
  projectFeatures,
  projects,
  screens,
  type FeatureDetection,
  type Project,
} from "../db/schema";
import { ApiError } from "../http";
import { listCatalogue, listIgnored } from "./catalogue";
import { requirePlatform } from "./platforms";
import { requireScreen } from "./steps";
import { visibleScreen } from "./visible-screen";

/** Per-project features checklist and detection (SPEC §8.1, §8.3). */

// ---------- detection ----------

async function detectionInput(projectId: string) {
  const rows = await getDb()
    .select({
      id: screens.id,
      key: screens.key,
      figmaName: screens.figmaName,
      annotationsUrl: screens.annotationsUrl,
      designContext: screens.designContext,
    })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), visibleScreen()))
    .orderBy(asc(screens.position));
  const annotations = await fetchManyAnnotations(rows.map((r) => r.annotationsUrl));
  return { rows, input: rows.map((r, i) => ({
      key: r.key,
      figmaName: r.figmaName,
      annotations: annotations[i] ?? null,
      context: parseDesignContext(r.designContext),
    })) };
}

async function runDetection(projectId: string): Promise<{ result: DetectionResult; screenIds: Map<string, string> }> {
  const [{ rows, input }, catalogue, ignored] = await Promise.all([detectionInput(projectId), listCatalogue(), listIgnored()]);
  const result = detectProject(input, catalogue, ignored.map((i) => i.name));
  return { result, screenIds: new Map(rows.map((r) => [r.key, r.id])) };
}

export type DetectSummary = DetectionResult["summary"];

/**
 * Re-detect (SPEC §8.3): replaces the project's `auto` occurrences, adds a project row for every newly found
 * feature (status, ticks and notes of existing rows stay), stores `projects.featureDetection`. One batch.
 */
export async function detectFeatures(project: Project): Promise<DetectSummary> {
  const db = getDb();
  const { result, screenIds } = await runDetection(project.id);
  const occ = result.occurrences.flatMap((o) => {
    const screenId = screenIds.get(o.screenKey);
    return screenId ? [{ projectId: project.id, featureId: o.featureId, screenId, box: o.box, source: "auto" as const, matchedName: o.matchedName.slice(0, 200), matchedVia: o.via ?? null }] : [];
  });
  const featureIds = [...new Set(occ.map((o) => o.featureId))];
  const detection: FeatureDetection = {
    at: new Date().toISOString(),
    screens: result.summary.totalScreens,
    screensWithComponents: result.summary.screensWithComponents,
    screensWithTree: result.summary.screensWithTree,
    unmapped: unmappedCount(result.unmapped),
  };
  const statements = [
    db.delete(featureOccurrences).where(and(eq(featureOccurrences.projectId, project.id), eq(featureOccurrences.source, "auto"))),
    ...chunk(occ, 500).map((part) => db.insert(featureOccurrences).values(part)),
    ...(featureIds.length
      ? [db.insert(projectFeatures).values(featureIds.map((featureId) => ({ projectId: project.id, featureId }))).onConflictDoNothing()]
      : []),
    db.update(projects).set({ featureDetection: detection }).where(eq(projects.id, project.id)),
  ] as const;
  const [first, ...rest] = statements;
  await db.batch([first, ...rest]);
  await syncHasIssues(project.id, featureIds, "auto");
  return result.summary;
}

/** Unmapped component names of this project right now (team; fetches every annotation file). */
export async function listUnmapped(project: Project): Promise<{ unmapped: UnmappedName[]; summary: DetectSummary }> {
  const { result } = await runDetection(project.id);
  // B13: keep the journey's Features stage (SPEC §8.4) in step with what the list shows after Map / Ignore.
  const count = unmappedCount(result.unmapped);
  if (project.featureDetection && project.featureDetection.unmapped !== count) {
    await getDb()
      .update(projects)
      .set({ featureDetection: { ...project.featureDetection, unmapped: count } })
      .where(eq(projects.id, project.id));
  }
  return { unmapped: result.unmapped, summary: result.summary };
}

/** B13: unmapped names the list shows by default (small components sit behind "Show small components"). */
export function unmappedCount(list: readonly UnmappedName[]): number {
  return list.filter((u) => !u.small).length;
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// ---------- reading ----------

const openOn = (state: PlatformState, platforms: readonly Platform[]): Platform[] =>
  platforms.filter((p) => state[p]?.status === "open");

export async function listProjectFeatures(project: Project): Promise<ProjectFeaturesData> {
  const db = getDb();
  const [rows, occ, linked, catalogue] = await Promise.all([
    db
      .select({ pf: projectFeatures, f: featureCatalogue })
      .from(projectFeatures)
      .innerJoin(featureCatalogue, eq(featureCatalogue.id, projectFeatures.featureId))
      .where(eq(projectFeatures.projectId, project.id))
      .orderBy(asc(sql`lower(${featureCatalogue.name})`)),
    db
      .select({
        id: featureOccurrences.id,
        featureId: featureOccurrences.featureId,
        screenKey: screens.key,
        box: featureOccurrences.box,
        source: featureOccurrences.source,
        matchedName: featureOccurrences.matchedName,
        via: featureOccurrences.matchedVia,
      })
      .from(featureOccurrences)
      .innerJoin(screens, eq(screens.id, featureOccurrences.screenId))
      .where(and(eq(featureOccurrences.projectId, project.id), visibleScreen()))
      .orderBy(asc(screens.position)),
    db
      .select({
        number: issues.number,
        featureId: issues.featureId,
        screenKey: screens.key,
        elementName: issues.elementName,
        severity: issues.severity,
        status: issues.status,
        platformState: issues.platformState,
        roundCreated: issues.roundCreated,
        severityConfirmedAt: issues.severityConfirmedAt,
        jiraKey: issues.jiraKey,
        lastSentTo: issues.lastSentTo,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(
        and(
          eq(issues.projectId, project.id),
          isNotNull(issues.featureId),
          isNull(issues.deletedAt),
          visibleScreen(),
          ne(issues.status, "suggested"),
          isNull(issues.duplicateOf),
        ),
      )
      .orderBy(asc(issues.number)),
    listCatalogue(),
  ]);

  const features: ProjectFeatureDto[] = rows.map(({ pf, f }) => ({
    id: f.id,
    key: f.key,
    name: f.name,
    kind: f.kind,
    vendor: f.vendor,
    statesToCheck: f.statesToCheck,
    active: f.active,
    platformState: pf.platformState,
    notes: pf.notes,
    assignee: pf.assignee,
    version: pf.version,
  }));
  const occurrences: FeatureOccurrenceDto[] = occ.map((o) => ({ ...o, box: o.box ?? null }));
  const featureIssues: FeatureIssueDto[] = linked.map((i) => ({
    number: i.number,
    featureId: i.featureId!,
    screenKey: i.screenKey,
    elementName: i.elementName,
    severity: i.severity,
    status: i.status,
    openOn: openOn(i.platformState, project.platforms),
    chips: progressChips(
      {
        status: i.status,
        severity: i.severity,
        severityConfirmed: i.severityConfirmedAt !== null,
        jiraKey: i.jiraKey,
        lastSentTo: i.lastSentTo,
        platforms: platformKeys(i.platformState),
        progress: issueProgress(i.platformState, i.roundCreated),
      },
      { split: project.platforms.length > 1 },
    ),
  }));
  return {
    features,
    occurrences,
    issues: featureIssues,
    options: catalogue.filter((f) => f.active).map(({ id, key, name, kind, vendor }) => ({ id, key, name, kind, vendor })),
    detection: project.featureDetection ?? null,
  };
}

// ---------- writing ----------

/** The catalogue feature (must exist; `active` required unless `allowInactive`). */
async function requireCatalogueFeature(featureId: string, allowInactive = false) {
  const [row] = await getDb().select().from(featureCatalogue).where(eq(featureCatalogue.id, featureId)).limit(1);
  if (!row) throw new ApiError("not_found", "Feature not found.");
  if (!row.active && !allowInactive) throw new ApiError("unprocessable", `"${row.name}" is inactive in the catalogue.`);
  return row;
}

/** Makes sure the project has a row for the feature (idempotent). */
export async function ensureProjectFeature(projectId: string, featureId: string): Promise<void> {
  await getDb().insert(projectFeatures).values({ projectId, featureId }).onConflictDoNothing();
}

export async function addProjectFeature(project: Project, featureId: string): Promise<void> {
  await requireCatalogueFeature(featureId);
  await ensureProjectFeature(project.id, featureId);
  await syncHasIssues(project.id, [featureId], "auto");
}

async function requireProjectFeature(projectId: string, featureId: string) {
  const [row] = await getDb()
    .select()
    .from(projectFeatures)
    .where(and(eq(projectFeatures.projectId, projectId), eq(projectFeatures.featureId, featureId)))
    .limit(1);
  if (!row) throw new ApiError("not_found", "This feature isn't in the project.");
  return row;
}

const stamp = (by: string) => ({ by, at: new Date().toISOString() });

/** Sets a feature's status on one platform. Idempotent, last write wins, no version (like Reviewed). */
export async function setFeatureStatus(project: Project, featureId: string, platform: Platform, status: FeatureStatus, by: string) {
  requirePlatform(project, platform);
  await requireProjectFeature(project.id, featureId);
  const patch = JSON.stringify({ status, ...stamp(by) });
  await getDb()
    .update(projectFeatures)
    .set({
      platformState: sql`${projectFeatures.platformState} || jsonb_build_object(${platform}::text, coalesce(${projectFeatures.platformState} -> ${platform}::text, '{}'::jsonb) || ${patch}::jsonb)`,
    })
    .where(and(eq(projectFeatures.projectId, project.id), eq(projectFeatures.featureId, featureId)));
}

/** Ticks (or unticks) one state of a feature on one platform. One statement, so concurrent ticks don't clobber. */
export async function setFeatureState(
  project: Project,
  featureId: string,
  platform: Platform,
  state: string,
  checked: boolean,
  by: string,
) {
  requirePlatform(project, platform);
  await requireProjectFeature(project.id, featureId);
  const f = await requireCatalogueFeature(featureId, true);
  if (!f.statesToCheck.includes(state)) throw new ApiError("unprocessable", `"${state}" isn't a state of ${f.name}.`);
  const p = sql`${platform}::text`;
  const cur = sql`coalesce(${projectFeatures.platformState} -> ${p}, '{}'::jsonb)`;
  const states = sql`coalesce(${projectFeatures.platformState} -> ${p} -> 'states', '{}'::jsonb)`;
  const next = checked
    ? sql`${states} || jsonb_build_object(${state}::text, ${JSON.stringify(stamp(by))}::jsonb)`
    : sql`${states} - ${state}::text`;
  await getDb()
    .update(projectFeatures)
    .set({ platformState: sql`${projectFeatures.platformState} || jsonb_build_object(${p}, ${cur} || jsonb_build_object('states', ${next}))` })
    .where(and(eq(projectFeatures.projectId, project.id), eq(projectFeatures.featureId, featureId)));
}

/** Notes / assignee (versioned: 409 with the latest on mismatch). */
export async function updateProjectFeature(
  project: Project,
  featureId: string,
  change: { version: number; notes?: string | null; assignee?: string | null },
) {
  const current = await requireProjectFeature(project.id, featureId);
  const set: Partial<typeof projectFeatures.$inferInsert> = {};
  if (change.notes !== undefined) set.notes = change.notes?.trim() ? change.notes.trim() : null;
  if (change.assignee !== undefined) set.assignee = change.assignee?.trim() ? change.assignee.trim() : null;
  const [row] = await getDb()
    .update(projectFeatures)
    .set({ ...set, version: sql`${projectFeatures.version} + 1` })
    .where(and(eq(projectFeatures.id, current.id), eq(projectFeatures.version, change.version)))
    .returning();
  if (!row) {
    const latest = await requireProjectFeature(project.id, featureId);
    throw new ApiError("conflict", "Someone else changed this feature — updated to the latest.", {
      latest: { notes: latest.notes, assignee: latest.assignee, version: latest.version },
    });
  }
  return { notes: row.notes, assignee: row.assignee, version: row.version };
}

/** "+ Feature" on a step: a manual whole-screen occurrence (no duplicate per feature and screen). */
export async function attachToScreen(project: Project, featureId: string, screenKey: string, by: string): Promise<FeatureOccurrenceDto> {
  await requireCatalogueFeature(featureId);
  const screen = await requireScreen(project.id, screenKey);
  await ensureProjectFeature(project.id, featureId);
  const db = getDb();
  const [existing] = await db
    .select()
    .from(featureOccurrences)
    .where(
      and(
        eq(featureOccurrences.projectId, project.id),
        eq(featureOccurrences.featureId, featureId),
        eq(featureOccurrences.screenId, screen.id),
        isNull(featureOccurrences.box),
      ),
    )
    .limit(1);
  const row =
    existing ??
    (
      await db
        .insert(featureOccurrences)
        .values({ projectId: project.id, featureId, screenId: screen.id, box: null, source: "manual", matchedName: `Added by ${by}` })
        .returning()
    )[0]!;
  await syncHasIssues(project.id, [featureId], by);
  return { id: row.id, featureId: row.featureId, screenKey, box: row.box ?? null, source: row.source, matchedName: row.matchedName, via: row.matchedVia ?? null };
}

/** Removes a manual occurrence (auto ones come back on Re-detect, so they can't be removed). */
export async function detachOccurrence(project: Project, occurrenceId: string): Promise<void> {
  const [row] = await getDb()
    .delete(featureOccurrences)
    .where(and(eq(featureOccurrences.id, occurrenceId), eq(featureOccurrences.projectId, project.id), eq(featureOccurrences.source, "manual")))
    .returning({ id: featureOccurrences.id });
  if (!row) throw new ApiError("not_found", "Only features added by hand can be removed from a screen.");
}

/**
 * SPEC §8.1 auto "Has issues": for each feature and platform with a linked live, non-suggested issue open on that
 * platform, a status of Not checked / Works becomes Has issues. Never the other way round.
 */
export async function syncHasIssues(projectId: string, featureIds: readonly (string | null | undefined)[], by: string): Promise<void> {
  const ids = [...new Set(featureIds.filter((f): f is string => Boolean(f)))];
  if (ids.length === 0) return;
  const db = getDb();
  const linked = await db
    .select({ featureId: issues.featureId, platformState: issues.platformState })
    .from(issues)
    .innerJoin(screens, eq(screens.id, issues.screenId))
    .where(
      and(
        eq(issues.projectId, projectId),
        inArray(issues.featureId, ids),
        isNull(issues.deletedAt),
        visibleScreen(),
        isNull(issues.duplicateOf),
        eq(issues.status, "open"),
      ),
    );
  const wanted = new Map<string, Set<Platform>>();
  for (const l of linked) {
    for (const p of PLATFORMS) {
      if (l.platformState[p]?.status !== "open") continue;
      const set = wanted.get(l.featureId!) ?? new Set<Platform>();
      set.add(p);
      wanted.set(l.featureId!, set);
    }
  }
  if (wanted.size === 0) return;
  const patch = JSON.stringify({ status: "has_issues", ...stamp(by) });
  const from = sql.join(
    AUTO_HAS_ISSUES_FROM.map((s) => sql`${s}`),
    sql`, `,
  );
  for (const [featureId, platforms] of wanted) {
    await ensureProjectFeature(projectId, featureId);
    for (const p of platforms) {
      await db
        .update(projectFeatures)
        .set({
          platformState: sql`${projectFeatures.platformState} || jsonb_build_object(${p}::text, coalesce(${projectFeatures.platformState} -> ${p}::text, '{}'::jsonb) || ${patch}::jsonb)`,
        })
        .where(
          and(
            eq(projectFeatures.projectId, projectId),
            eq(projectFeatures.featureId, featureId),
            sql`coalesce(${projectFeatures.platformState} -> ${p}::text ->> 'status', 'not_checked') in (${from})`,
          ),
        );
    }
  }
}

/** Validates an issue's feature (exists, active) and adds it to the project when it isn't there yet. */
export async function prepareIssueFeature(projectId: string, featureId: string | null | undefined): Promise<string | null> {
  if (!featureId) return null;
  await requireCatalogueFeature(featureId);
  await ensureProjectFeature(projectId, featureId);
  return featureId;
}

// ---------- refresh design data (SPEC §10) ----------

export type RefreshScreen = {
  key: string;
  annotationsUrl: string;
  designContext?: DesignContext | null;
  imageHash?: string | null;
  image?: { url: string; width: number; height: number; scale: number; frameW: number; frameH: number };
  thumb?: { url: string; width: number; height: number };
};

/** Swaps annotations (and optionally images) of matching screens, then re-detects. Issues etc. are untouched. */
export async function refreshDesignData(project: Project, list: readonly RefreshScreen[]): Promise<{ updated: number; summary: DetectSummary }> {
  const db = getDb();
  const keys = list.map((s) => s.key);
  const existing = new Set(
    (
      await db
        .select({ key: screens.key })
        .from(screens)
        .where(and(eq(screens.projectId, project.id), inArray(screens.key, keys.length ? keys : ["-"]), isNull(screens.deletedAt)))
    ).map((r) => r.key),
  );
  const updates = list
    .filter((s) => existing.has(s.key))
    .map((s) =>
      db
        .update(screens)
        .set({
          annotationsUrl: s.annotationsUrl,
          designContext: s.designContext ?? null,
          ...(s.imageHash ? { imageHash: s.imageHash } : {}),
          ...(s.image
            ? { imageUrl: s.image.url, imageW: s.image.width, imageH: s.image.height, imageScale: s.image.scale, frameW: s.image.frameW, frameH: s.image.frameH }
            : {}),
          ...(s.thumb ? { thumbUrl: s.thumb.url, thumbW: s.thumb.width, thumbH: s.thumb.height } : {}),
          version: sql`${screens.version} + 1`,
        })
        .where(and(eq(screens.projectId, project.id), eq(screens.key, s.key))),
    );
  if (updates.length) {
    const [first, ...rest] = updates;
    await db.batch([first!, ...rest]);
  }
  const summary = await detectFeatures(project);
  return { updated: updates.length, summary };
}

export type { FrameBox };
