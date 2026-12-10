import "server-only";
import { elementColor } from "@shared/element";
import sharp from "sharp";
import { after } from "next/server";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Platform } from "@shared/constants";
import { VISUAL_FACTS_VERSION, type PlatformFacts, type VisualFacts } from "@shared/visual-facts";
import { placeOn, platformKeys, toPlatformDtos } from "@/lib/issues/platforms";
import { measureFacts, type RawImage } from "@/lib/visual-facts/measure";
import { fetchAnnotations } from "./annotations";
import { getDb } from "./db";
import { buildShots, issues, screens } from "./db/schema";
import { visibleScreen } from "./services/visible-screen";

/**
 * Visual facts on the server (SPEC §9.4): decode the build shot with sharp, measure with the pure helpers in
 * `src/lib/visual-facts/measure.ts`, store on `issues.visual_facts`. Writing them bumps `updated_at` (so polling
 * picks them up) but never `version` (so nobody gets a false 409).
 */

const FETCH_TIMEOUT_MS = 20_000;
/** Shots above this many pixels are scaled down before measuring (positions are relative, so nothing shifts). */
const MAX_PIXELS = 8_000_000;

async function decode(url: string): Promise<RawImage | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    let img = sharp(buf).flatten({ background: "#ffffff" });
    const meta = await sharp(buf).metadata();
    const pixels = (meta.width ?? 0) * (meta.height ?? 0);
    if (pixels > MAX_PIXELS && meta.width) img = img.resize({ width: Math.floor(meta.width * Math.sqrt(MAX_PIXELS / pixels)) });
    const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, channels: info.channels };
  } catch (err) {
    console.error("visual facts: image fetch/decode failed", err);
    return null;
  }
}

/** Measures one issue on every platform it sits on a build shot, and stores the result. Null for design issues. */
export async function measureIssue(issueId: string): Promise<VisualFacts | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: issues.id,
      target: issues.target,
      buildShotId: issues.buildShotId,
      x: issues.x,
      y: issues.y,
      w: issues.w,
      h: issues.h,
      platformState: issues.platformState,
      expectedSpecs: issues.expectedSpecs,
      element: issues.element,
      deletedAt: issues.deletedAt,
      screenId: screens.id,
      frameW: screens.frameW,
      frameH: screens.frameH,
      annotationsUrl: screens.annotationsUrl,
      buildPlatform: sql<Platform | null>`(select ${buildShots.platform} from ${buildShots} where ${buildShots.id} = ${issues.buildShotId})`,
    })
    .from(issues)
    .innerJoin(screens, eq(screens.id, issues.screenId))
    .where(eq(issues.id, issueId))
    .limit(1);
  if (!row || row.deletedAt || row.target !== "build") return null;

  const platforms = platformKeys(row.platformState);
  const shotRows = await db
    .select()
    .from(buildShots)
    .where(and(eq(buildShots.screenId, row.screenId), isNull(buildShots.deletedAt)))
    .orderBy(desc(buildShots.createdAt));
  const current = new Map<Platform, (typeof shotRows)[number]>();
  for (const s of shotRows) if (!current.has(s.platform)) current.set(s.platform, s);
  const byId = new Map(shotRows.map((s) => [s.id, s]));
  // Shots an issue was placed on may have been replaced (still in history) — fetch any that aren't loaded.
  const placements = platforms.map((p) => ({ p, place: placeOn({ ...row, platforms: toPlatformDtos(row.platformState) }, p, current.get(p)?.id ?? null) }));
  const missing = placements.map((x) => x.place.buildShotId).filter((id): id is string => !!id && !byId.has(id));
  if (missing.length) for (const s of await db.select().from(buildShots).where(inArray(buildShots.id, missing))) byId.set(s.id, s);

  const annotations = row.annotationsUrl ? await fetchAnnotations(row.annotationsUrl) : null;
  const at = new Date().toISOString();
  const facts: VisualFacts = { v: VISUAL_FACTS_VERSION };
  const images = new Map<string, RawImage | null>();
  for (const { p, place } of placements) {
    const shot = place.buildShotId ? byId.get(place.buildShotId) : undefined;
    if (!shot) continue;
    if (!images.has(shot.url)) images.set(shot.url, await decode(shot.url));
    const img = images.get(shot.url);
    if (!img) continue;
    const f: PlatformFacts = measureFacts({
      img,
      geometry: place.geometry,
      shot: { id: shot.id, width: shot.width, height: shot.height, overlay: shot.overlay ?? null },
      frame: { width: row.frameW, height: row.frameH },
      expectedSpecs: row.expectedSpecs ?? null,
      elementColor: elementColor(row.element),
      annotations,
      at,
    });
    facts[p] = f;
  }
  await db.update(issues).set({ visualFacts: facts }).where(eq(issues.id, row.id));
  return facts;
}

/** Measures issues one after another; one failure never stops the rest. */
export async function measureIssues(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    try {
      await measureIssue(id);
    } catch (err) {
      console.error("visual facts: measuring failed", id, err);
    }
  }
}

/** Build-side issues of a project with no (or outdated) facts, oldest first. */
export async function missingFacts(projectId: string | null, limit: number): Promise<string[]> {
  const rows = await getDb()
    .select({ id: issues.id })
    .from(issues)
    .innerJoin(screens, eq(screens.id, issues.screenId))
    .where(
      and(
        projectId ? eq(issues.projectId, projectId) : undefined,
        eq(issues.target, "build"),
        isNull(issues.deletedAt),
        visibleScreen(),
        or(isNull(issues.visualFacts), lt(sql<number>`coalesce((${issues.visualFacts}->>'v')::int, 0)`, VISUAL_FACTS_VERSION)),
      ),
    )
    .orderBy(asc(issues.createdAt))
    .limit(limit);
  return rows.map((r) => r.id);
}

/** Build-side issues placed on (or following) a screen's shots — re-measured when the shots or their alignment change. */
export async function buildIssuesOnScreen(screenId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.screenId, screenId), eq(issues.target, "build"), isNull(issues.deletedAt)));
  return rows.map((r) => r.id);
}

/**
 * Runs `task` after the response is sent (Next `after`, kept alive on Vercel), so measuring never slows a save.
 * Outside a request (scripts) it runs at once; under Vitest it is skipped (tests call `measureIssue` directly).
 */
export function inBackground(task: () => Promise<void>): void {
  if (process.env.VITEST) return;
  const run = () => task().catch((err) => console.error("visual facts: background task failed", err));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Fire-and-forget re-measure of these issues (after the response). */
export function remeasureLater(ids: readonly string[]): void {
  if (ids.length) inBackground(() => measureIssues(ids));
}

/** Backfill (SPEC §9.4): measures up to `limit` missing issues of the project in the background. */
export function backfillLater(projectId: string, limit = 25): void {
  inBackground(async () => measureIssues(await missingFacts(projectId, limit)));
}
