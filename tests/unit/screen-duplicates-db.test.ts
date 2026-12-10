import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { getDb } from "@/server/db";
import { buildShots, categories, events, issues as issuesTable, projects, screens, type Project } from "@/server/db/schema";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { ApiError } from "@/server/http";
import { createIssue, listIssues, updateIssue } from "@/server/services/issues";
import { listHiddenScreens, markScreenDuplicate, unhideScreen } from "@/server/services/screen-duplicates";
import { listStepScreens } from "@/server/services/steps";
import { getProjectStats } from "@/server/stats";

/**
 * Mark screen as duplicate / Unhide (SPEC §6.3) against the real database with a throw-away project (hard-deleted
 * afterwards). Skipped when no database is configured.
 */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("duplicate screens (database)", () => {
  let project: Project;
  const ids: Record<string, string> = {};
  let dupShot = "";
  const ORIGINAL = "910-1";
  const DUP = "910-2";
  const OTHER = "910-3";

  const pin = (screenKey: string, over: Partial<CreateIssueBody> = {}): CreateIssueBody => ({
    screenKey,
    target: "design",
    shape: "pin",
    x: 0.4,
    y: 0.3,
    elementName: "Price",
    body: "Wrong colour",
    severity: "P2",
    platform: "ios",
    ...over,
  });

  async function fresh(): Promise<Project> {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    return p!;
  }

  async function expectError(p: Promise<unknown>, code: ApiError["code"]): Promise<void> {
    const err = await p.then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(code);
  }

  const screenOf = async (n: number) => {
    const [row] = await getDb()
      .select({ screenId: issuesTable.screenId, buildShotId: issuesTable.buildShotId, version: issuesTable.version })
      .from(issuesTable)
      .where(and(eq(issuesTable.projectId, project.id), eq(issuesTable.number, n)));
    return row!;
  };

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest duplicate screens (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_dup_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        platforms: ["ios"],
        status: "ready",
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    const rows = await db
      .insert(screens)
      .values(
        [ORIGINAL, DUP, OTHER].map((key, position) => ({
          projectId: project.id,
          categoryId: c!.id,
          key,
          figmaNodeId: key.replace("-", ":"),
          figmaName: `Screen ${key}`,
          displayName: position === 1 ? "Basket copy" : position === 0 ? "Basket" : "Search",
          position,
          frameW: 430,
          frameH: 932,
          imageUrl: `https://example.invalid/${key}.webp`,
          imageW: 860,
          imageH: 1864,
          imageScale: 2,
          thumbUrl: `https://example.invalid/${key}-t.webp`,
          thumbW: 240,
          thumbH: 520,
          // The original and the other screen are reviewed; only the duplicate isn't (first-pass test below).
          reviewedIosAt: position === 1 ? null : new Date(),
          reviewedIosBy: position === 1 ? null : "Tester",
        })),
      )
      .returning();
    for (const r of rows) ids[r.key] = r.id;
    const [b] = await db.insert(buildShots).values({ screenId: ids[DUP]!, platform: "ios", round: 1, url: "https://example.invalid/dup-build.png", width: 430, height: 932 }).returning();
    dupShot = b!.id;
  }, 30_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("enforces the rules: not itself, the original must be visible, no chains", async () => {
    await expectError(markScreenDuplicate(project, DUP, { original: DUP, note: null, moveIssues: true }, "Tester"), "bad_request");
    await expectError(markScreenDuplicate(project, DUP, { original: "999-9", note: null, moveIssues: true }, "Tester"), "not_found");
    // OTHER → ORIGINAL, then ORIGINAL can't be hidden (it has a hidden duplicate) and nothing can point at OTHER.
    await markScreenDuplicate(project, OTHER, { original: ORIGINAL, note: null, moveIssues: true }, "Tester");
    await expectError(markScreenDuplicate(project, ORIGINAL, { original: DUP, note: null, moveIssues: true }, "Tester"), "bad_request");
    await expectError(markScreenDuplicate(project, DUP, { original: OTHER, note: null, moveIssues: true }, "Tester"), "bad_request");
    await expectError(markScreenDuplicate(project, OTHER, { original: DUP, note: null, moveIssues: true }, "Tester"), "conflict");
    await unhideScreen(project, OTHER, { undoMove: false }, "Tester");
    await expectError(unhideScreen(project, OTHER, { undoMove: false }, "Tester"), "not_found");
  }, 30_000);

  it("hides the screen, moves its issues (numbers kept, shot copied), and drops it from steps, counts and exports", async () => {
    const design = await createIssue(project, pin(DUP), "Tester");
    const build = await createIssue(project, pin(DUP, { target: "build", buildShotId: dupShot, shape: "box", x: 0.1, y: 0.2, w: 0.3, h: 0.1 }), "Tester");
    const before = await getProjectStats(await fresh());
    expect(before.screens.total).toBe(3);
    expect(before.counts.open).toBe(2);

    const r = await markScreenDuplicate(await fresh(), DUP, { original: ORIGINAL, note: "Same frame twice", moveIssues: true }, "Tester");
    expect(r).toMatchObject({ key: DUP, original: { key: ORIGINAL, name: "Basket" }, moved: [design.number, build.number], kept: 0, copiedShots: 1 });
    // The only unreviewed screen is hidden now → the first pass completes.
    expect(r.firstPassCompletedAt).not.toBeNull();

    // Issues: same numbers, now on the original; the build issue sits on a copy of the duplicate's shot.
    expect((await screenOf(design.number)).screenId).toBe(ids[ORIGINAL]);
    const moved = await screenOf(build.number);
    expect(moved.screenId).toBe(ids[ORIGINAL]);
    expect(moved.buildShotId).not.toBe(dupShot);
    const [copy] = await getDb().select().from(buildShots).where(eq(buildShots.id, moved.buildShotId!));
    expect(copy).toMatchObject({ screenId: ids[ORIGINAL], url: "https://example.invalid/dup-build.png", platform: "ios" });
    const logged = await getDb().select({ type: events.type, data: events.data }).from(events).where(eq(events.projectId, project.id));
    expect(logged.filter((e) => e.type === "issue_moved")).toHaveLength(2);
    expect(logged.some((e) => e.type === "build_shot_added" && (e.data as { copiedFrom?: unknown }).copiedFrom)).toBe(true);
    expect(logged.some((e) => e.type === "screen_duplicate_marked" && (e.data as { note?: string }).note === "Same frame twice")).toBe(true);

    // Hidden everywhere it counts, still reachable directly.
    expect((await listStepScreens(project.id)).map((s) => s.key)).toEqual([ORIGINAL, OTHER]);
    const all = await listStepScreens(project.id, { hidden: true });
    expect(all.find((s) => s.key === DUP)?.duplicate).toMatchObject({ of: ORIGINAL, ofName: "Basket", note: "Same frame twice", markedBy: "Tester" });
    const after = await getProjectStats(await fresh());
    expect(after.screens.total).toBe(2);
    expect(after.counts.open).toBe(2);
    const data = await loadExportData(await fresh(), parseExportFilter(new URLSearchParams("status=open")), { appUrl: "https://snag.example.com" });
    expect(data.screens.map((s) => s.key)).toEqual([ORIGINAL, OTHER]);
    expect(data.issues.every((i) => i.screenKey === ORIGINAL)).toBe(true);
    expect(data.hiddenScreens).toEqual([expect.objectContaining({ key: DUP, duplicateOf: ORIGINAL, duplicateOfName: "Basket", markedBy: "Tester" })]);
    expect(await listHiddenScreens(project.id)).toEqual([expect.objectContaining({ key: DUP, issueCount: 0 })]);
  }, 30_000);

  it("Undo moves back only issues unchanged since the move and removes the copied shot", async () => {
    const onOriginal = await listIssues(await fresh(), { screen: ORIGINAL, status: ["open"] });
    const [edited, untouched] = onOriginal;
    await updateIssue(await fresh(), edited!.number, { version: edited!.version, body: "Edited after the move" }, "Tester");

    const r = await unhideScreen(await fresh(), DUP, { undoMove: true }, "Tester");
    expect(r.movedBack).toEqual([untouched!.number]);
    expect((await screenOf(untouched!.number)).screenId).toBe(ids[DUP]);
    expect((await screenOf(edited!.number)).screenId).toBe(ids[ORIGINAL]);
    expect((await listStepScreens(project.id)).map((s) => s.key)).toEqual([ORIGINAL, DUP, OTHER]);
    expect(await listHiddenScreens(project.id)).toEqual([]);
    // The build issue went back onto the duplicate's own shot; the copy is no longer used → removed.
    const copies = await getDb()
      .select({ id: buildShots.id })
      .from(buildShots)
      .where(and(eq(buildShots.screenId, ids[ORIGINAL]!), isNull(buildShots.deletedAt)));
    const buildIssue = onOriginal.find((i) => i.target === "build")!;
    if (buildIssue.number === untouched!.number) {
      expect((await screenOf(buildIssue.number)).buildShotId).toBe(dupShot);
      expect(copies).toHaveLength(0);
    } else {
      expect(copies).toHaveLength(1);
    }
  }, 30_000);

  it("Keep issues leaves them on the hidden screen (out of lists and counts); a plain Unhide restores them, moved issues stay", async () => {
    const kept = await createIssue(await fresh(), pin(DUP, { body: "Stays with the duplicate" }), "Tester");
    const onDup = (await listIssues(await fresh(), { screen: DUP, status: ["open"] })).map((i) => i.number);
    const r = await markScreenDuplicate(await fresh(), DUP, { original: ORIGINAL, note: null, moveIssues: false }, "Tester");
    expect(r.moved).toEqual([]);
    expect(r.kept).toBe(onDup.length);
    expect((await screenOf(kept.number)).screenId).toBe(ids[DUP]);
    const listed = (await listIssues(await fresh(), { status: ["open"] })).map((i) => i.number);
    expect(listed).not.toContain(kept.number);
    // Still reachable on the hidden screen itself (its banner view).
    expect((await listIssues(await fresh(), { screen: DUP, status: ["open"] })).map((i) => i.number)).toContain(kept.number);
    expect((await getProjectStats(await fresh())).counts.open).toBe(listed.length);

    await unhideScreen(await fresh(), DUP, { undoMove: false }, "Tester");
    expect((await listIssues(await fresh(), { status: ["open"] })).map((i) => i.number)).toContain(kept.number);
    const cleared = await getDb()
      .select({ data: events.data })
      .from(events)
      .where(and(eq(events.projectId, project.id), eq(events.type, "screen_duplicate_cleared")));
    expect(cleared.length).toBeGreaterThanOrEqual(2);
  }, 30_000);
});
