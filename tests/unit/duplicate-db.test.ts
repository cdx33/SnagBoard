import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newProjectSlug } from "@shared/slug";
import { getDb } from "@/server/db";
import {
  buildShots,
  categories,
  claudeHubs,
  events,
  featureCatalogue,
  featureOccurrences,
  issues,
  projectFeatures,
  projects,
  replies,
  screens,
  type Project,
} from "@/server/db/schema";
import { createIssue, addReply, listIssues } from "@/server/services/issues";
import { continueDuplicate, startDuplicate } from "@/server/services/duplicate";
import { deleteProject, getProjectById } from "@/server/services/projects";
import { getStorage } from "@/server/storage";

/** B15.2 Duplicate project against the real (dev) database and the local file store; throw-away projects. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

const ALL = { issues: true, buildShots: true, progress: true } as const;
const SCREENS = 24; // 3 files each + build shots: more than one copy chunk, so resuming is real

describe.skipIf(!hasDb)("Duplicate project (database + files, SPEC §10.1)", () => {
  let dir: string;
  let original: Project;
  const created: string[] = [];
  let featureId: string;

  const keyOf = (url: string) => getStorage().keyFromUrl(url)!;
  const filesOf = async (projectId: string) => {
    const rows = await getDb().select().from(screens).where(eq(screens.projectId, projectId));
    const shots = rows.length ? await getDb().select().from(buildShots).where(inArray(buildShots.screenId, rows.map((s) => s.id))) : [];
    return [...rows.flatMap((s) => [s.imageUrl, s.thumbUrl, s.annotationsUrl!]), ...shots.map((b) => b.url)].map(keyOf).sort();
  };
  const counts = async (projectId: string) => {
    const db = getDb();
    const screenRows = await db.select().from(screens).where(eq(screens.projectId, projectId));
    const issueRows = await db.select().from(issues).where(eq(issues.projectId, projectId));
    return {
      categories: (await db.select().from(categories).where(eq(categories.projectId, projectId))).length,
      screens: screenRows.length,
      shots: screenRows.length ? (await db.select().from(buildShots).where(inArray(buildShots.screenId, screenRows.map((s) => s.id)))).length : 0,
      issues: issueRows.length,
      numbers: issueRows.map((i) => `${i.number}:${i.status}:${i.severity}`).sort(),
      replies: issueRows.length ? (await db.select().from(replies).where(inArray(replies.issueId, issueRows.map((i) => i.id)))).length : 0,
    };
  };
  const duplicate = async (options: { issues: boolean; buildShots: boolean; progress: boolean }, name = "Duplicate (temporary)") => {
    const start = await startDuplicate(original.id, { name, options }, "Tester");
    created.push(start.projectId);
    return start;
  };
  const finish = async (projectId: string) => {
    const status = await continueDuplicate(projectId, 60_000);
    expect(status.done).toBe(true);
    return status;
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "snag-dup-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
    const db = getDb();
    const storage = getStorage();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest duplicate source (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b152_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios", "android"],
        currentRound: 2,
        firstPassCompletedAt: new Date(),
      })
      .returning();
    original = p!;
    const [c] = await db.insert(categories).values({ projectId: original.id, key: "c1", name: "Onboarding", position: 0 }).returning();
    const prefix = `projects/${original.id}`;
    const bytes = (n: number) => new Uint8Array(Array.from({ length: 5 + n }, (_, i) => (i * 7 + n) % 256));
    const keys = Array.from({ length: SCREENS }, (_, i) => `${900 + i}-1`);
    for (const [n, key] of keys.entries()) {
      await storage.put(`${prefix}/screens/${key}.webp`, bytes(n), "image/webp");
      await storage.put(`${prefix}/thumbs/${key}.webp`, bytes(n + 1), "image/webp");
      await storage.put(`${prefix}/annotations/${key}.json`, bytes(n + 2), "application/json");
    }
    const screenRows = await db
      .insert(screens)
      .values(
        keys.map((key, position) => ({
          projectId: original.id,
          categoryId: c!.id,
          key,
          figmaNodeId: key.replace("-", ":"),
          figmaName: `Screen ${key}`,
          displayName: `Screen ${key}`,
          position,
          frameW: 430,
          frameH: 932,
          imageUrl: storage.publicUrl(`${prefix}/screens/${key}.webp`),
          imageW: 860,
          imageH: 1864,
          imageScale: 2,
          thumbUrl: storage.publicUrl(`${prefix}/thumbs/${key}.webp`),
          thumbW: 240,
          thumbH: 520,
          annotationsUrl: storage.publicUrl(`${prefix}/annotations/${key}.json`),
          reviewedIosAt: position < 3 ? new Date() : null,
          reviewedIosBy: position < 3 ? "Anna" : null,
        })),
      )
      .returning();
    const first = screenRows.find((s) => s.key === keys[0])!;
    await storage.put(`${prefix}/build/${keys[0]}-1.png`, bytes(99), "image/png");
    const [shot] = await db
      .insert(buildShots)
      .values({ screenId: first.id, platform: "ios", round: 2, url: storage.publicUrl(`${prefix}/build/${keys[0]}-1.png`), width: 430, height: 932, overlay: { dx: 1, dy: 2, scale: 1 } })
      .returning();
    original = (await getProjectById(original.id))!;
    const design = await createIssue(original, { screenKey: keys[0]!, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Title", body: "Wrong colour", severity: "P1", platform: "ios" }, "Anna");
    await createIssue(original, { screenKey: keys[0]!, target: "build", shape: "pin", x: 0.2, y: 0.3, elementName: "Button", body: "Too small", severity: "P3", platform: "ios", buildShotId: shot!.id }, "Ben");
    await createIssue(original, { screenKey: keys[1]!, target: "design", shape: "box", x: 0.1, y: 0.1, w: 0.2, h: 0.2, elementName: "Icon", body: "Missing", severity: "P2", platform: "android" }, "Anna");
    await addReply(original, design.number, "Will fix", "Ben");
    original = (await getProjectById(original.id))!;
    const [feature] = await db.insert(featureCatalogue).values({ key: `vitest-b152-${Date.now()}`, name: `Vitest B152 ${Date.now()}` }).returning();
    featureId = feature!.id;
    await db.insert(projectFeatures).values({ projectId: original.id, featureId, platformState: { ios: { status: "works", by: "Anna", at: new Date().toISOString(), states: {} } } });
    await db.insert(featureOccurrences).values({ projectId: original.id, featureId, screenId: first.id, source: "manual", matchedName: "Title" });
    await db.insert(events).values({ projectId: original.id, type: "round_started", by: "Team", data: { round: 2 } });
  }, 60_000);

  afterAll(async () => {
    const db = getDb();
    for (const id of created) await db.delete(projects).where(eq(projects.id, id));
    if (original) await db.delete(projects).where(eq(projects.id, original.id));
    if (featureId) await db.delete(featureCatalogue).where(eq(featureCatalogue.id, featureId));
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  it("copies counts, issue numbers, statuses, images and history; the copy starts with a disabled Claude key", async () => {
    const start = await duplicate(ALL);
    expect(start).toMatchObject({ done: false, copied: 0, total: SCREENS * 3 + 1 });
    const copy = (await getProjectById(start.projectId))!;
    // Not openable until its files are there.
    expect(copy.status).toBe("importing");
    expect(copy.slug).not.toBe(original.slug);
    expect(copy.id).not.toBe(original.id);

    const done = await finish(start.projectId);
    expect(done).toMatchObject({ done: true, missing: 0 });
    const ready = (await getProjectById(start.projectId))!;
    expect(ready).toMatchObject({ status: "ready", currentRound: 2, packageId: original.packageId, lastIssueNumber: original.lastIssueNumber });
    expect(ready.firstPassCompletedAt).not.toBeNull();
    expect(ready.copiedFrom).toMatchObject({ projectId: original.id, name: original.name });
    expect(ready.copiedFrom?.progress).toBeUndefined();

    expect(await counts(ready.id)).toEqual(await counts(original.id));
    expect((await counts(ready.id)).issues).toBe(3);
    expect((await counts(ready.id)).replies).toBe(1);

    // Every image exists under the copy's own prefix with the same bytes' size, and nothing points back at the original.
    const storage = getStorage();
    const [mine, theirs] = [await filesOf(ready.id), await filesOf(original.id)];
    expect(mine).toHaveLength(theirs.length);
    expect(mine.every((k) => k.startsWith(`projects/${ready.id}/`))).toBe(true);
    for (const [i, key] of theirs.entries()) {
      const a = await storage.head(key);
      const b = await storage.head(mine[i]!);
      expect(b).not.toBeNull();
      expect(b).toEqual(a);
      expect(mine[i]!.slice(`projects/${ready.id}/`.length)).toBe(key.slice(`projects/${original.id}/`.length));
    }

    // Build-side issue points at the copied build shot; reviewed ticks, features and overlay came along.
    const copied = await listIssues(ready, { status: ["open"] });
    const build = copied.find((i) => i.target === "build")!;
    const [shot] = await getDb().select().from(buildShots).where(eq(buildShots.url, storage.publicUrl(mine.find((k) => k.includes("/build/"))!)));
    expect(build.buildShotId).toBe(shot!.id);
    expect(shot!.overlay).toEqual({ dx: 1, dy: 2, scale: 1 });
    expect((await getDb().select().from(screens).where(eq(screens.projectId, ready.id))).filter((s) => s.reviewedIosAt).length).toBe(3);
    expect(await getDb().select().from(projectFeatures).where(eq(projectFeatures.projectId, ready.id))).toHaveLength(1);
    expect(await getDb().select().from(featureOccurrences).where(eq(featureOccurrences.projectId, ready.id))).toHaveLength(1);

    // History copied, plus one "copied from" event.
    const ev = await getDb().select().from(events).where(eq(events.projectId, ready.id));
    const types = ev.map((e) => e.type);
    expect(types).toContain("round_started");
    expect(types.filter((t) => t === "issue_created")).toHaveLength(3);
    expect(ev.find((e) => e.type === "project_copied")).toMatchObject({ by: "Tester", data: { from: { id: original.id, name: original.name } } });

    // New hub key, switched off, different from any the original has.
    const [hub] = await getDb().select().from(claudeHubs).where(eq(claudeHubs.projectId, ready.id));
    expect(hub).toMatchObject({ enabled: false });
    expect(hub!.key).toBeTruthy();
    const [origHub] = await getDb().select().from(claudeHubs).where(eq(claudeHubs.projectId, original.id));
    expect(hub!.key).not.toBe(origHub?.key);
  }, 120_000);

  it("deleting the original leaves the copy intact, and the other way round", async () => {
    const start = await duplicate(ALL, "Copy to keep (temporary)");
    await finish(start.projectId);
    const second = await duplicate(ALL, "Copy to delete (temporary)");
    await finish(second.projectId);
    const storage = getStorage();
    const before = await counts(start.projectId);
    const copyFiles = await filesOf(start.projectId);

    // Deleting a copy never touches the original's files.
    const originalFiles = await filesOf(original.id);
    await deleteProject(second.projectId, "Copy to delete (temporary)");
    for (const key of originalFiles) expect(await storage.head(key)).not.toBeNull();

    // Deleting the original (on a stand-in so later tests keep theirs): the copy still has every file and row.
    const stand = await duplicate(ALL, "Stand-in (temporary)");
    await finish(stand.projectId);
    const standCopy = await duplicate(ALL, "Copy of stand-in (temporary)");
    // A copy of a copy: its marker names the stand-in.
    await finish(standCopy.projectId);
    await deleteProject(stand.projectId, "Stand-in (temporary)");
    expect(await getProjectById(stand.projectId)).toBeNull();
    const copyOfCopy = (await getProjectById(standCopy.projectId))!;
    expect(copyOfCopy.copiedFrom?.name).toBe(original.name);
    expect(await counts(standCopy.projectId)).toEqual(before);
    for (const key of await filesOf(standCopy.projectId)) expect(await storage.head(key)).not.toBeNull();
    for (const key of copyFiles) expect(await storage.head(key)).not.toBeNull();

    // And the first copy, now that the original's files could be gone: delete the original's files and the copy still serves.
    await getStorage().deletePrefix(`projects/${original.id}/`);
    for (const key of copyFiles) expect(await storage.head(key)).not.toBeNull();
    expect(await counts(start.projectId)).toEqual(before);
  }, 180_000);

  it("is resumable: a failure part-way keeps the progress, and the next call carries on", async () => {
    // (Runs on a fresh set of files: the previous test removed the original's.)
    const storage = getStorage();
    const prefix = `projects/${original.id}`;
    const rows = await getDb().select().from(screens).where(eq(screens.projectId, original.id));
    for (const [n, s] of rows.entries()) {
      await storage.put(`${prefix}/screens/${s.key}.webp`, new Uint8Array([n, 1]), "image/webp");
      await storage.put(`${prefix}/thumbs/${s.key}.webp`, new Uint8Array([n, 2]), "image/webp");
      await storage.put(`${prefix}/annotations/${s.key}.json`, new Uint8Array([n, 3]), "application/json");
    }
    await storage.put(`${prefix}/build/${rows[0]!.key}-1.png`, new Uint8Array([9]), "image/png");

    const start = await duplicate(ALL, "Resumable (temporary)");
    let calls = 0;
    const real = storage.copy.bind(storage);
    const spy = vi.spyOn(storage, "copy").mockImplementation(async (from, to) => {
      if (++calls > 20) throw new Error("network down");
      return real(from, to);
    });
    await expect(continueDuplicate(start.projectId, 60_000)).rejects.toThrow("network down");
    spy.mockRestore();

    const mid = (await getProjectById(start.projectId))!;
    expect(mid.status).toBe("importing");
    expect(mid.copiedFrom?.progress?.copied).toBeGreaterThan(0);
    expect(mid.copiedFrom!.progress!.copied).toBeLessThan(start.total);

    const done = await finish(start.projectId);
    expect(done).toMatchObject({ copied: start.total, total: start.total, missing: 0 });
    for (const key of await filesOf(start.projectId)) expect(await storage.head(key)).not.toBeNull();
    // Calling again on a finished copy is harmless.
    expect((await continueDuplicate(start.projectId)).done).toBe(true);
  }, 120_000);

  it("leaves out what is unticked: no issues, no progress, and the numbering restarts", async () => {
    const start = await duplicate({ issues: false, buildShots: false, progress: false }, "Bare (temporary)");
    await finish(start.projectId);
    const copy = (await getProjectById(start.projectId))!;
    expect(copy).toMatchObject({ currentRound: 1, lastIssueNumber: 0, firstPassCompletedAt: null, journey: null });
    const c = await counts(copy.id);
    expect(c).toMatchObject({ screens: SCREENS, issues: 0, replies: 0, shots: 0 });
    expect((await getDb().select().from(screens).where(eq(screens.projectId, copy.id))).every((s) => s.reviewedIosAt === null)).toBe(true);
    expect(await getDb().select().from(projectFeatures).where(eq(projectFeatures.projectId, copy.id))).toHaveLength(0);
    const types = (await getDb().select().from(events).where(eq(events.projectId, copy.id))).map((e) => e.type);
    expect(types).toEqual(["project_copied"]);
  }, 120_000);

  it("rejects issues without build shots, and an unfinished import", async () => {
    await expect(startDuplicate(original.id, { name: "x", options: { issues: true, buildShots: false, progress: true } }, null)).rejects.toMatchObject({ code: "unprocessable" });
    const [importing] = await getDb()
      .insert(projects)
      .values({ slug: newProjectSlug(), name: "Importing (temporary)", figmaFileKey: "T", figmaFileName: "T", figmaRootNodeId: "1:1", figmaUrl: "https://x.invalid", packageVersion: 1, packageId: `pkg_vitest_b152i_${Date.now()}`, device: { width: 1, viewportHeight: 1 } })
      .returning();
    created.push(importing!.id);
    await expect(startDuplicate(importing!.id, { name: "x", options: ALL }, null)).rejects.toMatchObject({ code: "conflict" });
    await expect(startDuplicate("00000000-0000-4000-8000-000000000000", { name: "x", options: ALL }, null)).rejects.toMatchObject({ code: "not_found" });
  });
});
