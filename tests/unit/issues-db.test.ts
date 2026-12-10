import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IssueElement } from "@shared/element";
import { newProjectSlug } from "@shared/slug";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { getDb } from "@/server/db";
import { buildShots, categories, events, issues as issuesTable, projects, screens, type Project } from "@/server/db/schema";
import { ApiError } from "@/server/http";
import {
  acceptIssue,
  addReply,
  countAutoDataIssues,
  createIssue,
  deleteIssue,
  getIssueWithReplies,
  listIssues,
  updateIssue,
} from "@/server/services/issues";
import { setBuildShotOverlay } from "@/server/services/steps";

/**
 * Runs against the real database (DATABASE_URL, the dev branch) with a throw-away project that is
 * hard-deleted afterwards. Skipped when no database is configured.
 */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("issues service (database)", () => {
  let project: Project;
  let shotId = "";
  const KEY = "900-1";

  const pin = (over: Partial<CreateIssueBody> = {}): CreateIssueBody => ({
    screenKey: KEY,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName: "Price",
    body: "Wrong colour",
    severity: "P2",
    platform: "ios",
    ...over,
  });

  async function expectConflict(p: Promise<unknown>): Promise<ApiError> {
    const err = await p.then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("conflict");
    return err as ApiError;
  }

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest issues (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    const [s] = await db
      .insert(screens)
      .values({
        projectId: project.id,
        categoryId: c!.id,
        key: KEY,
        figmaNodeId: "900:1",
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
      })
      .returning();
    const [b] = await db
      .insert(buildShots)
      .values({ screenId: s!.id, round: 1, url: "https://example.invalid/b.png", width: 430, height: 932 })
      .returning();
    shotId = b!.id;
  }, 30_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("allocates unique sequential numbers under concurrent creates", async () => {
    const created = await Promise.all(Array.from({ length: 10 }, (_, i) => createIssue(project, pin({ body: `Concurrent ${i}` }), "Tester")));
    const numbers = created.map((i) => i.number).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(created.every((i) => i.status === "open" && i.source === "human" && i.roundCreated === 1)).toBe(true);
  }, 30_000);

  it("never reuses a number after a delete", async () => {
    const a = await createIssue(project, pin(), "Tester");
    await deleteIssue(project, a.number, a.version, "Tester");
    const b = await createIssue(project, pin(), "Tester");
    expect(b.number).toBe(a.number + 1);
  }, 30_000);

  it("creates a box on a build shot and lists it for the screen", async () => {
    const box = await createIssue(project, pin({ target: "build", buildShotId: shotId, shape: "box", x: 0.1, y: 0.2, w: 0.3, h: 0.1 }), "Tester");
    expect(box).toMatchObject({ target: "build", buildShotId: shotId, shape: "box", w: 0.3, h: 0.1 });
    const list = await listIssues(project, { screen: KEY, status: ["open"] });
    expect(list.some((i) => i.number === box.number)).toBe(true);
  }, 30_000);

  it("rejects a stale version with 409 and the latest row", async () => {
    const issue = await createIssue(project, pin(), "Tester");
    const edited = await updateIssue(project, issue.number, { version: issue.version, body: "Edited by A" }, "A");
    expect(edited.version).toBe(issue.version + 1);
    const err = await expectConflict(updateIssue(project, issue.number, { version: issue.version, body: "Edited by B" }, "B"));
    expect((err.extra?.latest as { body: string }).body).toBe("Edited by A");
  }, 30_000);

  it("enforces status transitions and sets resolved fields", async () => {
    const issue = await createIssue(project, pin(), "Tester");
    const resolved = await updateIssue(project, issue.number, { version: issue.version, status: "resolved" }, "Ann");
    expect(resolved).toMatchObject({ status: "resolved", platforms: [{ platform: "ios", status: "resolved", resolvedBy: "Ann" }] });
    expect(resolved.platforms[0]!.resolvedAt).not.toBeNull();
    await expectConflict(updateIssue(project, issue.number, { version: resolved.version, status: "wont_fix" }, "Ann"));
    const reopened = await updateIssue(project, issue.number, { version: resolved.version, status: "open" }, "Ann");
    expect(reopened).toMatchObject({ status: "open", platforms: [{ platform: "ios", status: "open", resolvedAt: null, resolvedBy: null }] });
    await expectConflict(acceptIssue(project, issue.number, reopened.version, "Ann"));
  }, 30_000);

  it("keeps a status per platform; overall is open while any platform is open (SPEC §5)", async () => {
    const issue = await createIssue(project, pin(), "Tester");
    expect(issue.platforms.map((p) => [p.platform, p.status])).toEqual([["ios", "open"]]);
    const both = await updateIssue(project, issue.number, { version: issue.version, alsoOn: "android" }, "Ann");
    expect(both.platforms.map((p) => [p.platform, p.status])).toEqual([
      ["ios", "open"],
      ["android", "open"],
    ]);
    const fixed = await updateIssue(project, issue.number, { version: both.version, status: "resolved", platform: "android" }, "Ann");
    expect(fixed.status).toBe("open");
    expect(fixed.platforms.find((p) => p.platform === "android")).toMatchObject({ status: "resolved", resolvedBy: "Ann" });
    expect((await listIssues(project, { status: ["open"], platform: "android" })).map((i) => i.number)).not.toContain(issue.number);
    const done = await updateIssue(project, issue.number, { version: fixed.version, status: "resolved", platform: "ios" }, "Ann");
    expect(done.status).toBe("resolved");
    const assigned = await updateIssue(project, issue.number, { version: done.version, assignee: "Ben" }, "Ann");
    expect(assigned.assignee).toBe("Ben");
    const removed = await updateIssue(project, issue.number, { version: assigned.version, removeFrom: "android" }, "Ann");
    expect(removed.platforms.map((p) => p.platform)).toEqual(["ios"]);
    await expect(updateIssue(project, issue.number, { version: removed.version, removeFrom: "ios" }, "Ann")).rejects.toBeInstanceOf(ApiError);
  }, 30_000);

  it("soft-deletes, restores and logs events; replies count", async () => {
    const issue = await createIssue(project, pin(), "Tester");
    const deleted = await deleteIssue(project, issue.number, issue.version, "Tester");
    await expect(getIssueWithReplies(project, issue.number)).rejects.toMatchObject({ code: "not_found" });
    const restored = await updateIssue(project, issue.number, { version: deleted.version, restore: true }, "Tester");
    expect(restored.version).toBe(deleted.version + 1);
    await addReply(project, issue.number, "On it", "Bob");
    const thread = await getIssueWithReplies(project, issue.number);
    expect(thread.issue.replyCount).toBe(1);
    expect(thread.replies[0]).toMatchObject({ authorName: "Bob", body: "On it" });
    const types = (await getDb().select({ type: events.type }).from(events).where(eq(events.issueId, issue.id))).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(["issue_created", "issue_deleted", "issue_restored", "reply_added"]));
  }, 30_000);

  it("stores type and expected specs; a type change is logged (B10)", async () => {
    const expectedSpecs = { kind: "layer" as const, nodeId: "9:9", name: "Hero", box: { x: 0, y: 0, w: 430, h: 300 } };
    const issue = await createIssue(project, pin({ type: "colour", expectedSpecs }), "Tester");
    expect(issue).toMatchObject({ type: "colour", expectedSpecs });
    expect((await listIssues(project, { type: ["colour"] })).map((i) => i.number)).toContain(issue.number);
    expect((await listIssues(project, { type: ["none"] })).map((i) => i.number)).not.toContain(issue.number);
    const changed = await updateIssue(project, issue.number, { version: issue.version, type: null }, "Ann");
    expect(changed.type).toBeNull();
    const edits = await getDb().select({ type: events.type, data: events.data }).from(events).where(eq(events.issueId, issue.id));
    expect(edits.some((e) => e.type === "issue_edited" && JSON.stringify(e.data).includes("colour"))).toBe(true);
  }, 30_000);

  it("stores the element (B16); B17: Expected only when attached, rebuilt per kind; a retarget removes it", async () => {
    const element: IssueElement = {
      v: 1,
      source: "hover",
      nodeId: "I1:12;5:1",
      name: "Close icon",
      path: "Card › Button › Close icon",
      type: "INSTANCE",
      kind: "icon",
      box: { x: 48, y: 164, w: 24, h: 24 },
      componentName: "Icon/Close",
      spec: { fills: [{ hex: "#FFFFFF", name: null }] },
      parent: { nodeId: "I1:12", name: "Button", autoLayout: null },
    };
    // Not attached: no Expected, even though the element has a spec.
    const plain = await createIssue(project, pin({ elementName: "Close icon", element }), "Tester");
    expect(plain.element).toEqual(element);
    expect(plain.expectedSpecs).toBeNull();
    expect(plain.autoData).toBeNull();

    // Attached: the server rebuilds it from the element for its kind (no text specs for an icon).
    const forged = { kind: "text" as const, nodeId: "x", name: "x", box: { x: 48, y: 164, w: 24, h: 24 }, font: { family: "Arial", style: "Bold", weight: 700, size: 99, lineHeightPx: null, letterSpacingPx: 0 }, color: "#000000", colorName: null, styleName: null };
    const issue = await createIssue(project, pin({ elementName: "Close icon", element, expectedSpecs: forged }), "Tester");
    expect(issue.expectedSpecs).toEqual({ kind: "layer", nodeKind: "icon", nodeId: "I1:12;5:1", name: "Close icon", box: element.box, fill: { hex: "#FFFFFF", name: null } });

    const label: IssueElement = {
      ...element,
      source: "picker",
      nodeId: "I1:12;5:3",
      name: "Label",
      path: "Card › Button › Label",
      type: "TEXT",
      kind: "text",
      box: { x: 80, y: 164, w: 120, h: 24 },
      componentName: null,
      spec: {
        font: { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 16, letterSpacingPx: 0, textCase: null, textAlign: null },
        color: { hex: "#FFFFFF", name: null },
      },
    };
    const moved = await updateIssue(project, issue.number, { version: issue.version, element: label }, "Ann");
    expect(moved.element?.nodeId).toBe("I1:12;5:3");
    expect(moved.expectedSpecs).toBeNull();
    const log = await getDb().select({ type: events.type, data: events.data }).from(events).where(eq(events.issueId, issue.id));
    expect(log.some((e) => e.type === "issue_edited" && JSON.stringify(e.data).includes("Card › Button › Label"))).toBe(true);
    expect(log.some((e) => e.type === "issue_edited" && JSON.stringify(e.data).includes('"expected"'))).toBe(true);

    // Attach the text suggestion by PATCH; then remove it.
    const attached = await updateIssue(project, issue.number, { version: moved.version, expectedSpecs: forged }, "Ann");
    expect(attached.expectedSpecs).toMatchObject({ kind: "text", nodeId: "I1:12;5:3", color: "#FFFFFF", font: { family: "Gotham", size: 14 } });
    const removed = await updateIssue(project, issue.number, { version: attached.version, expectedSpecs: null }, "Ann");
    expect(removed.expectedSpecs).toBeNull();

    // Older packages: no element, the client's Expected stays as it was.
    const old = await createIssue(project, pin({ expectedSpecs: { kind: "layer", nodeId: "9:9", name: "Hero", box: { x: 0, y: 0, w: 1, h: 1 } } }), "Tester");
    expect(old.element).toBeNull();
    expect(old.expectedSpecs?.nodeId).toBe("9:9");
  }, 30_000);

  it("names the element from the description when none is given (B17)", async () => {
    const { elementName: _drop, ...noName } = pin();
    void _drop;
    const issue = await createIssue(project, { ...noName, body: "Checkout button colour is wrong on the sale banner, should be cherry" }, "Tester");
    expect(issue.elementName).toBe("Checkout button colour is wrong on the sale banner, should");
    expect(issue.elementName.length).toBeLessThanOrEqual(60);
  }, 30_000);

  it("confirms or removes auto data, logs it and filters on it (B17)", async () => {
    const issue = await createIssue(project, pin({ expectedSpecs: { kind: "layer", nodeId: "9:8", name: "Banner", box: { x: 0, y: 0, w: 10, h: 10 } } }), "Tester");
    await getDb().update(issuesTable).set({ autoData: { expected: true, feature: true } }).where(eq(issuesTable.id, issue.id));
    expect((await listIssues(project, { status: "all", autoData: true })).map((i) => i.number)).toContain(issue.number);
    expect(await countAutoDataIssues(project)).toBeGreaterThanOrEqual(1);

    const fresh = (await listIssues(project, { status: "all", numbers: [issue.number] }))[0]!;
    expect(fresh.autoData).toEqual({ expected: true, feature: true });
    const kept = await updateIssue(project, issue.number, { version: fresh.version, confirmAuto: "expected" }, "Ann");
    expect(kept.autoData).toEqual({ feature: true });
    expect(kept.expectedSpecs?.nodeId).toBe("9:8");
    const done = await updateIssue(project, issue.number, { version: kept.version, confirmAuto: "feature" }, "Ann");
    expect(done.autoData).toBeNull();
    expect((await listIssues(project, { status: "all", autoData: true })).map((i) => i.number)).not.toContain(issue.number);
    const log = await getDb().select({ data: events.data }).from(events).where(eq(events.issueId, issue.id));
    expect(log.filter((e) => JSON.stringify(e.data).includes('"confirmed"'))).toHaveLength(2);

    // Removing an auto Expected clears its flag too.
    await getDb().update(issuesTable).set({ autoData: { expected: true } }).where(eq(issuesTable.id, issue.id));
    const again = (await listIssues(project, { status: "all", numbers: [issue.number] }))[0]!;
    const gone = await updateIssue(project, issue.number, { version: again.version, expectedSpecs: null }, "Ann");
    expect(gone.expectedSpecs).toBeNull();
    expect(gone.autoData).toBeNull();
  }, 30_000);

  it("saves, resets and bounds a build shot's overlay alignment (B10)", async () => {
    const saved = await setBuildShotOverlay(project, KEY, shotId, { overlay: { dx: 3, dy: -10, scale: 1.02 } });
    expect(saved.overlay).toEqual({ dx: 3, dy: -10, scale: 1.02 });
    const reset = await setBuildShotOverlay(project, KEY, shotId, { overlay: null });
    expect(reset.overlay).toBeNull();
    await expect(setBuildShotOverlay(project, KEY, shotId, { overlay: { dx: 5000, dy: 0, scale: 1 } })).rejects.toMatchObject({ code: "bad_request" });
    await expect(setBuildShotOverlay(project, KEY, "00000000-0000-0000-0000-000000000000", { overlay: null })).rejects.toMatchObject({ code: "not_found" });
  }, 30_000);

  it("needs a name to create", async () => {
    await expect(createIssue(project, pin(), null)).rejects.toMatchObject({ code: "unprocessable" });
  });
});
