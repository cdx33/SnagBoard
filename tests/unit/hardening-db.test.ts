import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import { UNLOCK_RATE_LIMIT } from "@shared/constants";
import { beginUnlockAttempt, finishUnlockAttempt } from "@/server/auth/rate-limit";
import { getDb } from "@/server/db";
import { authAttempts, categories, projects, screens, type Project } from "@/server/db/schema";
import { projectRevision } from "@/server/revision";
import { createIssue, listIssues, setJiraKeys } from "@/server/services/issues";
import { finishFirstPass, startRound } from "@/server/services/rounds";
import { deleteScreen, listStepScreens, requireWritableProject, restoreScreen, setReviewed } from "@/server/services/steps";
import { addSuggestions, decideSuggestionsOnScreen, planSuggestions, undoSuggestionsOnScreen } from "@/server/services/suggestions";
import { countFoundIssues, getProjectStats } from "@/server/stats";

/** B08 server rules against the real (dev) database; throw-away project, hard-deleted afterwards. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("hardening (database)", () => {
  let project: Project;
  const A = "920-1";
  const B = "920-2";
  const C = "920-3";
  const ip = `vitest-${Date.now()}`;

  const reload = async () => {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    project = p!;
    return project;
  };
  const issueOn = (screenKey: string, elementName = "Title") =>
    createIssue(project, { screenKey, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName, body: "Wrong colour", severity: "P2" }, "Tester");

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest hardening (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b08_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    await db.insert(screens).values(
      [A, B, C].map((key, position) => ({
        projectId: project.id,
        categoryId: c!.id,
        key,
        figmaNodeId: key.replace("-", ":"),
        figmaName: `Screen ${key}`,
        displayName: `Screen ${key}`,
        position,
        frameW: 430,
        frameH: 932,
        imageUrl: "https://example.invalid/a.webp",
        imageW: 860,
        imageH: 1864,
        imageScale: 2,
        thumbUrl: "https://example.invalid/t.webp",
        thumbW: 240,
        thumbH: 520,
      })),
    );
  }, 30_000);

  afterAll(async () => {
    const db = getDb();
    if (project) await db.delete(projects).where(eq(projects.id, project.id));
    await db.delete(authAttempts).where(eq(authAttempts.ip, ip));
  }, 30_000);

  it("deleting a screen hides it and its issues everywhere; Undo brings both back", async () => {
    const onC = await issueOn(C, "Price");
    await issueOn(A);
    const before = await projectRevision(project);

    const res = await deleteScreen(project, C, "Team");
    expect(res).toMatchObject({ key: C, issueCount: 1, firstPassCompletedAt: null });
    expect((await listStepScreens(project.id)).map((s) => s.key)).toEqual([A, B]);
    expect((await listIssues(project, { status: ["open"] })).map((i) => i.number)).not.toContain(onC.number);
    const stats = await getProjectStats(project);
    expect(stats.counts.open).toBe(1);
    expect(stats.screens.total).toBe(2);
    expect(await countFoundIssues(project.id)).toBe(1);
    expect((await setJiraKeys(project, { [onC.number]: "ABC-1" }, "Team")).missing).toEqual([onC.number]);
    expect(await projectRevision(project)).not.toBe(before);
    await expect(deleteScreen(project, C, "Team")).rejects.toMatchObject({ code: "not_found" });

    await restoreScreen(project, C);
    expect((await listStepScreens(project.id)).map((s) => s.key)).toEqual([A, B, C]);
    expect((await getProjectStats(project)).counts.open).toBe(2);
    await expect(restoreScreen(project, C)).rejects.toMatchObject({ code: "not_found" });
  }, 60_000);

  it("deleting the last unreviewed screen completes the first pass (SPEC §5)", async () => {
    await setReviewed(project, A, true, "ios", "Tester");
    const r = await setReviewed(project, B, true, "ios", "Tester");
    expect(r.firstPassJustCompleted).toBe(false);
    const res = await deleteScreen(project, C, "Team");
    expect(res.firstPassCompletedAt).not.toBeNull();
    expect((await reload()).firstPassCompletedAt).not.toBeNull();
    await restoreScreen(project, C);
    // Once set it stays, even though C is unreviewed again.
    expect((await reload()).firstPassCompletedAt).not.toBeNull();
    expect((await finishFirstPass(project, "Team")).firstPassCompletedAt).not.toBeNull();
  }, 60_000);

  it("bulk reject / accept of a screen's suggestions, each with Undo", async () => {
    const paste = {
      format: "snag-suggestions@1",
      project: project.slug,
      suggestions: [1, 2].map((n) => ({ screenKey: B, target: "design", shape: "pin", x: 0.1 * n, y: 0.2, elementName: `Thing ${n}`, body: "Looks off here", severity: "P3" })),
    };
    const added = await addSuggestions(project, await planSuggestions(project, paste), "Claude run");
    const numbers = added.map((i) => i.number);

    expect(await decideSuggestionsOnScreen(project, B, "reject", "Team")).toEqual(numbers);
    expect((await getProjectStats(project)).counts.suggested).toBe(0);
    expect(await undoSuggestionsOnScreen(project, B, "reject", numbers, "Team")).toEqual(numbers);
    expect((await getProjectStats(project)).counts.suggested).toBe(2);

    expect(await decideSuggestionsOnScreen(project, B, "accept", "Team")).toEqual(numbers);
    expect((await getProjectStats(project)).counts.suggested).toBe(0);
    expect(await undoSuggestionsOnScreen(project, B, "accept", numbers, "Team")).toEqual(numbers);
    const stats = await getProjectStats(project);
    expect(stats.counts.suggested).toBe(2);
    // Undo never touches human issues: their numbers are ignored.
    const human = (await listIssues(project, { status: ["open"] })).map((i) => i.number);
    expect(await undoSuggestionsOnScreen(project, A, "accept", human, "Team")).toEqual([]);
  }, 60_000);

  it("starting a round needs the round the caller saw (no double skip)", async () => {
    const r = await startRound(await reload(), 1, "Team");
    expect(r.currentRound).toBe(2);
    await expect(startRound(await reload(), 1, "Team")).rejects.toMatchObject({ code: "conflict" });
  }, 30_000);

  it("an archived project is read-only for writes", async () => {
    await expect(requireWritableProject(project.slug)).resolves.toMatchObject({ id: project.id });
    await getDb().update(projects).set({ status: "archived" }).where(eq(projects.id, project.id));
    await expect(requireWritableProject(project.slug)).rejects.toMatchObject({ code: "conflict", message: expect.stringMatching(/archived/) });
    await getDb().update(projects).set({ status: "ready" }).where(eq(projects.id, project.id));
  }, 30_000);

  it("unlock rate limit: at most 5 failures per IP in 10 minutes, even when attempts race", async () => {
    const attempts = await Promise.all(Array.from({ length: 8 }, () => beginUnlockAttempt(ip)));
    for (const a of attempts) if (!a.blocked) await finishUnlockAttempt(a.id, false);
    expect(attempts.filter((a) => !a.blocked).length).toBeLessThanOrEqual(UNLOCK_RATE_LIMIT.maxFailures);
    expect((await beginUnlockAttempt(ip)).blocked).toBe(true);
  }, 60_000);

  it("a right passcode doesn't count as a failure", async () => {
    const other = `${ip}-ok`;
    try {
      for (let i = 0; i < UNLOCK_RATE_LIMIT.maxFailures + 2; i++) {
        const a = await beginUnlockAttempt(other);
        expect(a.blocked).toBe(false);
        await finishUnlockAttempt(a.id, true);
      }
    } finally {
      await getDb().delete(authAttempts).where(eq(authAttempts.ip, other));
    }
  }, 60_000);
});
