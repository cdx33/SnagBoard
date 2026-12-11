import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import { getDb } from "@/server/db";
import { buildShots, categories, projects, screens, type Project } from "@/server/db/schema";
import { continueDuplicate, startDuplicate } from "@/server/services/duplicate";
import { getProjectById } from "@/server/services/projects";
import { addBuildShot, listBuildShots } from "@/server/services/steps";
import { getStorage } from "@/server/storage";
import { stitchLayout } from "@/lib/stitch/layout";
import type { BuildShotStitch } from "@/lib/stitch/types";

/** B18 stitched build shots against the real (dev) database and the local file store; throw-away projects. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("Stitched build shots (database, SPEC §6.1 Stitch)", () => {
  let dir: string;
  let project: Project;
  const created: string[] = [];
  const KEY = "950-1";
  const TS = 1_765_000_000_000;

  const url = (path: string) => getStorage().publicUrl(`projects/${project.id}/build/${path}`);
  const stitchOf = (over: Partial<BuildShotStitch> = {}): BuildShotStitch => ({
    v: 1,
    width: 430,
    parts: [1, 2, 3].map((n) => ({ url: url(`${KEY}-ios-${TS}-p${n}.png`), width: 430, height: 932 })),
    seams: [
      { overlap: 300, auto: 300, confidence: 0.9 },
      { overlap: 250, auto: 260, confidence: 0.3 },
    ],
    bands: { top: 54, bottom: 80 },
    keepSticky: true,
    ...over,
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "snag-stitch-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
    const db = getDb();
    const storage = getStorage();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest stitch (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b18_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "c1", name: "PDP", position: 0 }).returning();
    const prefix = `projects/${project.id}`;
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    await storage.put(`${prefix}/screens/${KEY}.webp`, bytes, "image/webp");
    await storage.put(`${prefix}/thumbs/${KEY}.webp`, bytes, "image/webp");
    await db.insert(screens).values({
      projectId: project.id,
      categoryId: c!.id,
      key: KEY,
      figmaNodeId: "950:1",
      figmaName: "PDP long",
      displayName: "PDP long",
      position: 0,
      frameW: 430,
      frameH: 2000,
      imageUrl: storage.publicUrl(`${prefix}/screens/${KEY}.webp`),
      imageW: 860,
      imageH: 4000,
      imageScale: 2,
      thumbUrl: storage.publicUrl(`${prefix}/thumbs/${KEY}.webp`),
      thumbW: 240,
      thumbH: 520,
    });
    for (const n of [1, 2, 3]) await storage.put(`${prefix}/build/${KEY}-ios-${TS}-p${n}.png`, bytes, "image/png");
    await storage.put(`${prefix}/build/${KEY}-ios-${TS}.png`, bytes, "image/png");
    project = (await getProjectById(project.id))!;
  }, 60_000);

  afterAll(async () => {
    const db = getDb();
    for (const id of created) await db.delete(projects).where(eq(projects.id, id));
    if (project) await db.delete(projects).where(eq(projects.id, project.id));
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  it("stores the parts and seams with the shot and returns them", async () => {
    const stitch = stitchOf();
    const { height } = stitchLayout(stitch);
    const shot = await addBuildShot(project, KEY, { url: url(`${KEY}-ios-${TS}.png`), width: 430, height, platform: "ios", stitch }, "Anna");
    expect(shot.stitch).toEqual(stitch);
    expect((await listBuildShots(project, KEY, "ios"))[0]!.stitch).toEqual(stitch);
  });

  it("refuses a height that doesn't match the seams, a too-tall image and parts outside this project", async () => {
    const stitch = stitchOf();
    const base = { url: url(`${KEY}-ios-${TS}.png`), width: 430, platform: "ios" as const };
    await expect(addBuildShot(project, KEY, { ...base, height: stitchLayout(stitch).height + 40, stitch }, "Anna")).rejects.toMatchObject({ code: "unprocessable" });
    await expect(addBuildShot(project, KEY, { ...base, height: 900, stitch: { ...stitch, width: 431 } }, "Anna")).rejects.toMatchObject({ code: "unprocessable" });
    const tall = stitchOf({
      parts: Array.from({ length: 6 }, (_, i) => ({ url: url(`${KEY}-ios-${TS}-p${i + 1}.png`), width: 430, height: 9000 })),
      seams: Array.from({ length: 5 }, () => ({ overlap: 0, auto: 0, confidence: 0 })),
    });
    await expect(addBuildShot(project, KEY, { ...base, height: stitchLayout(tall).height, stitch: tall }, "Anna")).rejects.toMatchObject({ code: "unprocessable" });
    const foreign = stitchOf();
    foreign.parts[1] = { ...foreign.parts[1]!, url: "https://example.com/other.png" };
    await expect(addBuildShot(project, KEY, { ...base, height: stitchLayout(foreign).height, stitch: foreign }, "Anna")).rejects.toMatchObject({ code: "unprocessable" });
  });

  it("Duplicate project copies the part files and points the copy's stitch at them", async () => {
    const start = await startDuplicate(project.id, { name: "Vitest stitch copy (temporary)", options: { issues: false, buildShots: true, progress: false } }, "Tester");
    created.push(start.projectId);
    // screen image + thumb + stitched image + 3 parts
    expect(start.total).toBe(6);
    expect((await continueDuplicate(start.projectId, 60_000)).done).toBe(true);
    const copyScreens = await getDb().select().from(screens).where(eq(screens.projectId, start.projectId));
    const [shot] = await getDb().select().from(buildShots).where(inArray(buildShots.screenId, copyScreens.map((s) => s.id)));
    const storage = getStorage();
    expect(shot!.stitch!.parts).toHaveLength(3);
    for (const part of shot!.stitch!.parts) {
      const key = storage.keyFromUrl(part.url)!;
      expect(key.startsWith(`projects/${start.projectId}/build/`)).toBe(true);
      expect(await storage.head(key)).not.toBeNull();
    }
  });
});
