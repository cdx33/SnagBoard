import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { getDb } from "@/server/db";
import { categories, events, issues, projects, screens, type Project } from "@/server/db/schema";
import { loadClaudeData, markClaudeExport } from "@/server/claude/data";
import { parseExportFilter } from "@/server/exports/query";
import { applyChanges, planChanges, planVersions, undoChanges } from "@/server/services/changes";
import { createIssue, updateIssue } from "@/server/services/issues";
import { getProjectStats } from "@/server/stats";

/** Export for Claude + Paste from Claude on a real database (DATABASE_URL); throw-away project. Skipped without it. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("Export for Claude and Paste from Claude (database, SPEC §9.2)", () => {
  let project: Project;
  const KEY = "930-1";
  const APP = "https://snag.test";
  const pin = (elementName: string, severity: "P1" | "P2" | "P3" = "P2"): CreateIssueBody => ({
    screenKey: KEY,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName,
    body: `${elementName} is wrong`,
    severity,
    platform: "ios",
  });
  const changes = (list: unknown[], note = "Triage of round 1") => ({ format: "snag-changes@1", project: project.slug, note, changes: list });
  const reload = async () => {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    project = p!;
  };
  const issue = async (number: number) => {
    const [row] = await getDb()
      .select()
      .from(issues)
      .where(and(eq(issues.projectId, project.id), eq(issues.number, number)));
    return row!;
  };

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest claude (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b12_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    await db.insert(screens).values({
      projectId: project.id,
      categoryId: c!.id,
      key: KEY,
      figmaNodeId: "930:1",
      figmaName: "Screen",
      displayName: "Screen",
      position: 0,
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
  }, 30_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("duplicates: the PATCH rules, and left out of the numbers", async () => {
    const a = await createIssue(project, pin("Title", "P1"), "Tester");
    const b = await createIssue(project, pin("Heading", "P1"), "Tester");
    const before = await getProjectStats(project);
    const marked = await updateIssue(project, b.number, { version: b.version, duplicateOf: a.number }, "Tester");
    expect(marked.duplicateOf).toBe(a.number);
    const after = await getProjectStats(project);
    expect(after.counts.open).toBe(before.counts.open - 1);
    expect(after.bySeverity.P1).toBe(before.bySeverity.P1 - 1);
    expect(after.duplicates).toBe(1);
    // An original can't become a duplicate; a duplicate can't be an original; not itself.
    await expect(updateIssue(project, a.number, { version: a.version, duplicateOf: b.number }, "Tester")).rejects.toMatchObject({ code: "unprocessable" });
    await expect(updateIssue(project, a.number, { version: a.version, duplicateOf: a.number }, "Tester")).rejects.toMatchObject({ code: "unprocessable" });
    const [edited] = await getDb()
      .select()
      .from(events)
      .where(and(eq(events.issueId, (await issue(b.number)).id), eq(events.type, "issue_edited")));
    expect(edited!.data).toMatchObject({ from: { duplicateOf: null }, to: { duplicateOf: a.number } });
  });

  it("paste changes: preview → apply (events via Claude + note) → undo restores", async () => {
    const c = await createIssue(project, pin("Price"), "Tester");
    const d = await createIssue(project, pin("Button"), "Tester");
    const input = changes([
      { issue: c.number, set: { severity: "P1", assignee: "Anna", jiraKey: "abc-77" } },
      { issue: d.number, set: { status: "resolved" } },
      { issue: 999, set: { severity: "P3" } },
      { new: { screenKey: KEY, target: "design", shape: "pin", x: 0.2, y: 0.2, elementName: "Logo", body: "Logo is smaller.", severity: "P3" } },
    ]);

    const preview = await planChanges(project, input);
    expect(preview.rows.map((r) => [r.id, r.warning === null, r.needsTeam])).toEqual([
      ["0:severity", true, true],
      ["0:assignee", true, true],
      ["0:jiraKey", true, true],
      ["1:status:ios", true, true],
      ["2:severity", false, true],
      ["3:new", true, false],
    ]);
    // Nothing was written by the preview.
    expect((await issue(c.number)).severity).toBe("P2");

    const applied = await applyChanges(project, input, { by: "Anna", team: true, selected: null, versions: planVersions(preview) });
    expect(applied).toMatchObject({ applied: 4, issues: [c.number, d.number], note: "Triage of round 1" });
    expect(applied.created).toHaveLength(1);
    const ci = await issue(c.number);
    expect(ci).toMatchObject({ severity: "P1", assignee: "Anna", jiraKey: "ABC-77", version: c.version + 1 });
    expect((await issue(d.number)).status).toBe("resolved");
    expect((await issue(applied.created[0]!)).status).toBe("suggested");

    const logged = await getDb().select().from(events).where(eq(events.projectId, project.id));
    const ofBatch = logged.filter((e) => (e.data as { batch?: string } | null)?.batch === applied.batch);
    expect(ofBatch.map((e) => e.type).sort()).toEqual(["changes_applied", "issue_created", "issue_edited", "issue_edited", "jira_keys_set", "status_changed", "suggestions_imported"]);
    for (const e of ofBatch) expect(e.data).toMatchObject({ source: "claude", note: "Triage of round 1" });

    const undone = await undoChanges(project, applied.batch, { by: "Anna", team: true });
    expect(undone).toMatchObject({ reverted: 4, rejected: applied.created, skipped: [] });
    expect(await issue(c.number)).toMatchObject({ severity: "P2", assignee: null, jiraKey: null });
    expect((await issue(d.number)).status).toBe("open");
    expect((await issue(applied.created[0]!)).deletedAt).not.toBeNull();
    await expect(undoChanges(project, applied.batch, { by: "Anna", team: true })).rejects.toMatchObject({ code: "conflict" });
  });

  it("undo leaves a field that was changed again since", async () => {
    const e = await createIssue(project, pin("Badge"), "Tester");
    const applied = await applyChanges(project, changes([{ issue: e.number, set: { severity: "P3" } }]), { by: "Anna", team: true, selected: null });
    const now = await issue(e.number);
    await updateIssue(project, e.number, { version: now.version, severity: "P1" }, "Ben");
    const undone = await undoChanges(project, applied.batch, { by: "Anna", team: true });
    expect(undone.reverted).toBe(0);
    expect(undone.skipped[0]).toMatch(/changed since \(now P1\)/);
    expect((await issue(e.number)).severity).toBe("P1");
  });

  it("an issue edited after the preview → 409, nothing applied", async () => {
    const f = await createIssue(project, pin("Tab"), "Tester");
    const g = await createIssue(project, pin("Tab bar"), "Tester");
    const input = changes([
      { issue: f.number, set: { severity: "P1" } },
      { issue: g.number, set: { severity: "P1" } },
    ]);
    const preview = await planChanges(project, input);
    await updateIssue(project, g.number, { version: g.version, elementName: "Tab bar (renamed)" }, "Ben");
    await expect(applyChanges(project, input, { by: "Anna", team: true, selected: null, versions: planVersions(preview) })).rejects.toMatchObject({ code: "conflict" });
    expect((await issue(f.number)).severity).toBe("P2");
    expect((await issue(g.number)).severity).toBe("P2");
  });

  it("without team: new suggestions apply, changes to existing issues are refused", async () => {
    const h = await createIssue(project, pin("Search"), "Tester");
    const input = changes([
      { issue: h.number, set: { severity: "P1" } },
      { new: { screenKey: KEY, target: "design", shape: "pin", x: 0.6, y: 0.6, elementName: "Footer", body: "Footer is missing.", severity: "P2" } },
    ]);
    await expect(applyChanges(project, input, { by: "Guest", team: false, selected: null })).rejects.toMatchObject({ code: "forbidden" });
    const onlyNew = await applyChanges(project, input, { by: "Guest", team: false, selected: new Set(["1:new"]) });
    expect(onlyNew).toMatchObject({ applied: 0, issues: [] });
    expect(onlyNew.created).toHaveLength(1);
    expect((await issue(h.number)).severity).toBe("P2");
    // Undoing a batch of only new suggestions needs no team either.
    expect(await undoChanges(project, onlyNew.batch, { by: "Guest", team: false })).toMatchObject({ rejected: onlyNew.created });
  });

  it("a paste for another project is refused", async () => {
    await expect(planChanges(project, { ...changes([{ issue: 1, set: { severity: "P1" } }]), project: "otherproject" })).rejects.toMatchObject({ code: "unprocessable" });
  });

  it("dataset numbers equal the dashboard's, and a ZIP records lastClaudeExportAt", async () => {
    const filter = parseExportFilter(new URLSearchParams("status=all"));
    const c = await loadClaudeData(project, filter, { mode: "full", since: null, cards: true, screens: false }, { appUrl: APP, live: false });
    expect(c.stats).toEqual(await getProjectStats(project));
    expect(c.activity.length).toBeGreaterThan(0);
    expect(c.data.issues.every((i) => i.status !== "suggested")).toBe(true);

    const at = new Date("2026-12-07T09:00:00.000Z");
    await markClaudeExport(project, at);
    await reload();
    expect(project.lastClaudeExportAt?.toISOString()).toBe(at.toISOString());

    // "Changes since last Claude export": only issues touched after it.
    await getDb().update(projects).set({ lastClaudeExportAt: sql`now()` }).where(eq(projects.id, project.id));
    const k = await createIssue(project, pin("New one"), "Tester");
    await reload();
    const since = await loadClaudeData(project, filter, { mode: "since_last", since: null, cards: true, screens: false }, { appUrl: APP, live: false });
    expect(since.since).not.toBeNull();
    expect(since.data.issues.map((i) => i.number)).toEqual([k.number]);
  });
});
