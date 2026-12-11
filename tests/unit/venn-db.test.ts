import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import { patchIssueBodySchema, proposalLinksBodySchema, type CreateIssueBody } from "@/lib/issues/schemas";
import { updateProjectBodySchema } from "@/lib/import/schemas";
import { getDb } from "@/server/db";
import { categories, events, projects, screens, type Project } from "@/server/db/schema";
import { parseExportFilter } from "@/server/exports/query";
import { loadExportData } from "@/server/exports/data";
import { getIssueTimeline } from "@/server/issue-timeline";
import { buildSend } from "@/server/send/sends";
import { getSendTemplate } from "@/server/send/templates";
import { createIssue, setProposalLinks, updateIssue } from "@/server/services/issues";
import { updateProject } from "@/server/services/projects";
import { DEFAULT_VENN_OPTIONS } from "@/lib/send/venn-options";

/** B19: proposal links (write-back, timeline, exports) and the project's Venn store. Local test database only. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe("request bodies (B19)", () => {
  it("PATCH issue takes proposalUrl alone (no version), https only; proposal-links takes a number → url map", () => {
    expect(patchIssueBodySchema.safeParse({ proposalUrl: "https://editor.example.com/p/1" }).success).toBe(true);
    expect(patchIssueBodySchema.safeParse({ proposalUrl: null }).success).toBe(true);
    expect(patchIssueBodySchema.safeParse({ proposalUrl: "http://editor.example.com/p/1" }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ proposalUrl: "https://editor.example.com/p/1", body: "x" }).success).toBe(false);
    expect(proposalLinksBodySchema.safeParse({ links: { "12": "https://editor.example.com/p/1" } }).success).toBe(true);
    expect(proposalLinksBodySchema.safeParse({ links: { abc: "https://editor.example.com/p/1" } }).success).toBe(false);
    expect(proposalLinksBodySchema.safeParse({ links: {} }).success).toBe(false);
  });

  it("project PATCH takes a lowercase store key (or null) and up to 10 comparison keys", () => {
    expect(updateProjectBodySchema.safeParse({ version: 1, vennStoreKey: "sculpted-uat" }).success).toBe(true);
    expect(updateProjectBodySchema.safeParse({ version: 1, vennStoreKey: null }).success).toBe(true);
    expect(updateProjectBodySchema.safeParse({ version: 1, vennStoreKey: "Sculpted UAT" }).success).toBe(false);
    expect(updateProjectBodySchema.safeParse({ version: 1, vennCompareStores: ["a-uat", "b-uat"] }).success).toBe(true);
    expect(updateProjectBodySchema.safeParse({ version: 1, vennCompareStores: Array.from({ length: 11 }, (_, i) => `s${i}x`) }).success).toBe(false);
  });
});

describe.skipIf(!hasDb)("proposal links and the Venn store (database, B19)", () => {
  let project: Project;
  const KEY = "921-1";
  const APP = "https://snag.test";
  const URL_A = "https://store-editor.example.com/proposals/a1";
  const URL_B = "https://store-editor.example.com/proposals/b2";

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
        name: "Vitest venn (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b19_${Date.now()}`,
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
      figmaNodeId: "921:1",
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

  it("sets links from a paste (any link holder), skips unchanged ones, reports unknown numbers, logs one event", async () => {
    const a = await createIssue(project, pin("Price"), "Tester");
    const b = await createIssue(project, pin("Title"), "Tester");
    const first = await setProposalLinks(project, { [a.number]: URL_A, [b.number]: URL_A, "999": URL_B }, "Dev");
    expect(first.updated).toEqual([
      { number: a.number, proposalUrl: URL_A },
      { number: b.number, proposalUrl: URL_A },
    ]);
    expect(first.missing).toEqual([999]);
    const again = await setProposalLinks(project, { [a.number]: URL_A, [b.number]: URL_B }, "Dev");
    expect(again.unchanged).toEqual([a.number]);
    expect(again.updated).toEqual([{ number: b.number, proposalUrl: URL_B }]);
    const logged = await getDb().select().from(events).where(eq(events.projectId, project.id));
    const linked = logged.filter((e) => e.type === "proposals_linked");
    expect(linked).toHaveLength(2);
    expect(linked.map((e) => (e.data as { count: number }).count).sort()).toEqual([1, 2]);

    // The timeline shows "Proposal created" with the link (project-level event, matched by number).
    const steps = await getIssueTimeline(project, b.number);
    const proposals = steps.filter((s) => s.kind === "proposal");
    expect(proposals.map((s) => [s.text, s.url])).toEqual([
      ["Proposal created", URL_A],
      ["Proposal created", URL_B],
    ]);
    expect(proposals[0]!.by).toBe("Dev");

    // Exports carry it.
    const data = await loadExportData(project, open(), { appUrl: APP, skip: null });
    expect(data.issues.find((i) => i.number === b.number)!.proposalUrl).toBe(URL_B);
  }, 60_000);

  it("PATCH proposalUrl sets and removes the link (logged); removal shows on the timeline", async () => {
    const c = await createIssue(project, pin("Button"), "Tester");
    const set = await updateIssue(project, c.number, { proposalUrl: URL_A }, "Dev");
    expect(set.proposalUrl).toBe(URL_A);
    expect(set.version).toBe(c.version + 1);
    const same = await updateIssue(project, c.number, { proposalUrl: URL_A }, "Dev");
    expect(same.version).toBe(set.version); // nothing changed, nothing logged
    const removed = await updateIssue(project, c.number, { proposalUrl: null }, "Team");
    expect(removed.proposalUrl).toBeNull();
    const steps = (await getIssueTimeline(project, c.number)).filter((s) => s.kind === "proposal");
    expect(steps.map((s) => s.text)).toEqual(["Proposal created", "Proposal link removed"]);
  }, 60_000);

  it("the project's Venn store is saved, summarised, and fills the task's Store line", async () => {
    const saved = await updateProject(project.id, { version: project.version, vennStoreKey: "sculpted-uat", vennCompareStores: ["other-uat"] }, "Team");
    expect(saved.vennStoreKey).toBe("sculpted-uat");
    expect(saved.vennCompareStores).toEqual(["other-uat"]);
    const [fresh] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    const template = await getSendTemplate("fix-with-venn-proposal");
    const send = await buildSend(fresh!, template, open(), false, APP, { venn: { ...DEFAULT_VENN_OPTIONS, compare: ["other-uat"] } });
    expect(send.text).toContain("Store: sculpted-uat (Venn MCP)");
    expect(send.text).toContain("check how other-uat configure this");
    expect(send.platforms?.length).toBe(send.numbers.length);
    // A store typed in the dialog wins over the project's.
    const typed = await buildSend(fresh!, template, open(), false, APP, { venn: { ...DEFAULT_VENN_OPTIONS, store: "mine-uat" } });
    expect(typed.text).toContain("Store: mine-uat (Venn MCP)");
    const cleared = await updateProject(project.id, { version: saved.version, vennStoreKey: null, vennCompareStores: [] }, "Team");
    expect(cleared.vennStoreKey).toBeNull();
  }, 60_000);
});
