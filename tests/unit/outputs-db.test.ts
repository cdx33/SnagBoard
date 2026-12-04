import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportSchema } from "@shared/export-schema";
import { newProjectSlug } from "@shared/slug";
import { buildExportJson } from "@/lib/exports/json";
import { renderReport } from "@/lib/exports/report";
import { getDb } from "@/server/db";
import { buildShots, categories, events, issues, projects, screens, type Project } from "@/server/db/schema";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { createIssue, listIssues, setJiraKeys, updateIssue } from "@/server/services/issues";
import { decideSuggestionsOnScreen, addSuggestions, planSuggestions } from "@/server/services/suggestions";
import { getProjectStats } from "@/server/stats";

/** Real database (DATABASE_URL, the dev branch), throw-away project, hard-deleted afterwards. Skipped without it. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE && process.env.BLOB_READ_WRITE_TOKEN);

describe.skipIf(!hasDb)("outputs: suggestions, Jira keys, exports (database)", () => {
  let project: Project;
  const WITH_SHOT = "910-1";
  const NO_SHOT = "910-2";
  let shotId = "";

  const paste = (suggestions: unknown[], slug = () => project.slug) => ({ format: "snag-suggestions@1", project: slug(), suggestions });
  const pin = (over: Record<string, unknown> = {}) => ({
    screenKey: WITH_SHOT,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName: "Price",
    body: "Price is black; the design uses Cherry Cocoa.",
    severity: "P2",
    ...over,
  });

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest outputs (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_out_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    const screen = (key: string, position: number) => ({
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
    });
    const [s1] = await db.insert(screens).values(screen(WITH_SHOT, 0)).returning();
    await db.insert(screens).values(screen(NO_SHOT, 1));
    const [b] = await db.insert(buildShots).values({ screenId: s1!.id, round: 1, url: "https://example.invalid/b.png", width: 1290, height: 2796 }).returning();
    shotId = b!.id;
  }, 30_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("plans a paste: unknown screen, build target without a shot, box outside the image and bad entries are listed, never guessed", async () => {
    const plan = await planSuggestions(
      project,
      paste([
        pin(),
        pin({ screenKey: "999-9" }),
        pin({ screenKey: NO_SHOT, target: "build" }),
        pin({ shape: "box", w: 0.8, h: 0.2, x: 0.5, y: 0.5 }),
        pin({ x: 3 }),
      ]),
    );
    expect(plan.planned).toHaveLength(1);
    expect(plan.rows.map((r) => r.ok)).toEqual([true, false, false, false, false]);
    expect(plan.rows[1]!.error).toMatch(/999-9 isn't in this project/);
    expect(plan.rows[2]!.error).toMatch(/no build shot/);
    expect(plan.rows[3]!.error).toMatch(/inside the image/);
    expect(plan.rows[4]!.error).toMatch(/^x:/);
    expect(plan.rows[0]!.screenName).toBe(`Screen ${WITH_SHOT}`);
  }, 30_000);

  it("refuses a paste made for another project or with a wrong envelope", async () => {
    await expect(planSuggestions(project, paste([pin()], () => "zzzzzzzzzzzz"))).rejects.toMatchObject({ code: "unprocessable" });
    await expect(planSuggestions(project, { format: "nope" })).rejects.toMatchObject({ code: "bad_request" });
  }, 30_000);

  it("creates suggested/claude issues with consecutive numbers after the human ones, on the current build shot", async () => {
    const human = await createIssue(project, { screenKey: WITH_SHOT, target: "design", shape: "pin", x: 0.1, y: 0.1, elementName: "Title", body: "Wrong font", severity: "P2" }, "Tester");
    const plan = await planSuggestions(project, paste([pin(), pin({ target: "build", shape: "box", x: 0.05, y: 0.14, w: 0.4, h: 0.03, elementName: "Hero" }), pin({ screenKey: NO_SHOT, elementName: "Footer" })]));
    const created = await addSuggestions(project, plan, "api");
    expect(created.map((i) => i.number)).toEqual([human.number + 1, human.number + 2, human.number + 3]);
    expect(created.every((i) => i.status === "suggested" && i.source === "claude" && i.authorName === "Claude" && i.roundCreated === 1)).toBe(true);
    const build = created.find((i) => i.elementName === "Hero")!;
    expect(build).toMatchObject({ target: "build", buildShotId: shotId, shape: "box", w: 0.4, h: 0.03 });
    expect(created.find((i) => i.elementName === "Price")).toMatchObject({ buildShotId: null, w: null, h: null });
    // The next human issue continues the numbering (the counter was bumped by 3).
    const next = await createIssue(project, { screenKey: WITH_SHOT, target: "design", shape: "pin", x: 0.1, y: 0.1, elementName: "Next", body: "Another one", severity: "P3" }, "Tester");
    expect(next.number).toBe(human.number + 4);
    const types = (await getDb().select({ type: events.type }).from(events).where(eq(events.projectId, project.id))).map((e) => e.type);
    expect(types).toContain("suggestions_imported");
  }, 60_000);

  it("keeps suggestions out of the counts and out of every export except the Suggested counter", async () => {
    const stats = await getProjectStats(project);
    expect(stats.counts.suggested).toBe(3);
    expect(stats.counts.open).toBe(2);
    const filter = parseExportFilter(new URLSearchParams("status=all"));
    const data = await loadExportData(project, filter, { appUrl: "https://snag.test", specs: false });
    expect(data.issues.map((i) => i.status)).toEqual(["open", "open"]);
    expect(data.counts.suggested).toBe(3);
    expect(renderReport(data)).not.toContain("Footer");
    expect(exportSchema.safeParse(buildExportJson(data)).success).toBe(true);
    const onlySuggested = await loadExportData(project, parseExportFilter(new URLSearchParams("status=suggested")), { appUrl: "https://snag.test", specs: false });
    expect(onlySuggested.issues).toEqual([]);
  }, 60_000);

  it("accepts all suggestions on one screen (open, counted) and leaves the other screen alone", async () => {
    const accepted = await decideSuggestionsOnScreen(project, WITH_SHOT, "accept", "Team");
    expect(accepted).toHaveLength(2);
    const stats = await getProjectStats(project);
    expect(stats.counts).toMatchObject({ open: 4, suggested: 1 });
    expect((await listIssues(project, { screen: NO_SHOT, status: ["suggested"] })).map((i) => i.elementName)).toEqual(["Footer"]);
    expect(await decideSuggestionsOnScreen(project, WITH_SHOT, "accept", "Team")).toEqual([]);
    await expect(decideSuggestionsOnScreen(project, "999-9", "accept", "Team")).rejects.toMatchObject({ code: "not_found" });
  }, 60_000);

  it("sets Jira keys in bulk (unknown numbers reported), clears them, and filters by hasJira", async () => {
    const all = await listIssues(project, { status: "all" });
    const [a, b] = [all[0]!, all[1]!];
    const res = await setJiraKeys(project, { [String(a.number)]: "ABC-1", [String(b.number)]: "ABC-2", "9999": "ABC-3" }, "Team");
    expect(res.updated.map((u) => u.jiraKey)).toEqual(["ABC-1", "ABC-2"]);
    expect(res.missing).toEqual([9999]);
    expect((await listIssues(project, { status: "all", hasJira: true })).map((i) => i.jiraKey)).toEqual(["ABC-1", "ABC-2"]);
    expect((await listIssues(project, { status: "all", hasJira: false })).length).toBe(all.length - 2);
    const cleared = await setJiraKeys(project, { [String(a.number)]: null }, "Team");
    expect(cleared.updated).toEqual([{ number: a.number, jiraKey: null }]);
    const rows = await getDb().select({ n: issues.number, k: issues.jiraKey, v: issues.version }).from(issues).where(eq(issues.id, a.id));
    expect(rows[0]).toMatchObject({ k: null });
    expect(rows[0]!.v).toBe(a.version + 2);
  }, 60_000);

  it("PATCH with only jiraKey needs no version; any other change still needs one", async () => {
    const [issue] = await listIssues(project, { status: "all", hasJira: false });
    const set = await updateIssue(project, issue!.number, { jiraKey: "XYZ-9" }, "api");
    expect(set).toMatchObject({ jiraKey: "XYZ-9", version: issue!.version + 1 });
    const stale = await updateIssue(project, issue!.number, { version: issue!.version, severity: "P1" }, "api").catch((e: unknown) => e);
    expect(stale).toMatchObject({ code: "conflict" });
    const types = (await getDb().select({ type: events.type }).from(events).where(eq(events.issueId, issue!.id))).map((e) => e.type);
    expect(types).toContain("jira_keys_set");
  }, 60_000);
});
