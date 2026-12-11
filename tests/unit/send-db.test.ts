import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { getDb } from "@/server/db";
import { categories, events, issues, projects, screens, type Project } from "@/server/db/schema";
import { parseExportFilter } from "@/server/exports/query";
import { buildSend, recordSend } from "@/server/send/sends";
import { getSendTemplate } from "@/server/send/templates";
import { addReply, createIssue, setJiraKeys, updateIssue } from "@/server/services/issues";

/** Real database (DATABASE_URL, the dev branch), throw-away project, hard-deleted afterwards. Skipped without it. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("Send to… (database, SPEC §9.1)", () => {
  let project: Project;
  const KEY = "920-1";
  const APP = "https://snag.test";

  const pin = (elementName: string): CreateIssueBody => ({
    screenKey: KEY,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName,
    body: "Wrong colour",
    severity: "P2",
    platform: "ios",
  });
  const open = () => parseExportFilter(new URLSearchParams("status=open"));

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest send (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b09_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    await db.insert(screens).values({
      projectId: project.id,
      categoryId: c!.id,
      key: KEY,
      figmaNodeId: "920:1",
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

  it("records handoffs without editing the issue; only-new skips unchanged issues until they change", async () => {
    const jira = await getSendTemplate("create-jira");
    const a = await createIssue(project, pin("Title"), "Tester");
    const b = await createIssue(project, pin("Button"), "Tester");
    const c = await createIssue(project, pin("Price"), "Tester");

    const first = await buildSend(project, jira, open(), true, APP);
    expect(first.numbers).toEqual([a.number, b.number, c.number]);
    expect(first.text.startsWith(jira.body.trimEnd())).toBe(true);
    expect(first.text).toContain("snag-report@10");

    expect(await recordSend(project, jira, first.numbers, "Ann")).toEqual({ recorded: 3 });
    const [row] = await getDb().select().from(issues).where(and(eq(issues.projectId, project.id), eq(issues.number, a.number)));
    expect(row).toMatchObject({ lastSentTo: "create-jira", version: a.version });
    expect(row!.lastSentAt).not.toBeNull();
    const logged = await getDb().select().from(events).where(and(eq(events.projectId, project.id), eq(events.type, "issues_sent")));
    expect(logged).toHaveLength(1);

    expect((await buildSend(project, jira, open(), true, APP)).numbers).toEqual([]);
    expect((await buildSend(project, jira, open(), false, APP)).numbers).toHaveLength(3);

    // An edit or a reply re-includes the issue; a Jira key paste does not.
    await updateIssue(project, a.number, { version: a.version, body: "Wrong colour and size" }, "Ann");
    await addReply(project, b.number, "Still wrong on 1.2", "Ann");
    await setJiraKeys(project, { [String(c.number)]: "APP-1" }, "Team");
    expect((await buildSend(project, jira, open(), true, APP)).numbers).toEqual([a.number, b.number]);

    // Another template's sends don't count; summaries record nothing.
    const venn = await getSendTemplate("fix-with-venn-proposal");
    expect((await buildSend(project, venn, open(), true, APP)).numbers).toHaveLength(3);
    expect((await buildSend(project, venn, open(), false, APP)).text).toContain("snag-tasks@8");
    expect(await recordSend(project, await getSendTemplate("standup-summary"), [a.number], "Ann")).toEqual({ recorded: 0 });
  }, 60_000);
});
