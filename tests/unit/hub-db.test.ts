import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newProjectSlug } from "@shared/slug";
import { claudeExportSchema } from "@shared/claude-export-schema";
import { buildClaudeJson } from "@/lib/claude/data-json";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { GET as hubRoute } from "@/app/c/[key]/[[...path]]/route";
import { loadClaudeData } from "@/server/claude/data";
import { getDb } from "@/server/db";
import { categories, claudeHubs, projects, screens, type Project } from "@/server/db/schema";
import { parseExportFilter } from "@/server/exports/query";
import { overRateLimit, resolveHub } from "@/server/hub/access";
import { renderHub } from "@/server/hub/pages";
import { getClaudeHubState, getHubRow, recordBaseline, setHubAccess, setSetupStep } from "@/server/services/claude-hub";
import { createIssue, updateIssue } from "@/server/services/issues";
import { getProjectStats } from "@/server/stats";

/** Claude hub + Set up Claude project on a real database (DATABASE_URL); throw-away project. Skipped without it. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("Claude hub and setup (database, SPEC §8.7, §9.3)", () => {
  let project: Project;
  const KEYS = ["940-1", "940-2"];
  const APP = "https://snag.test";
  const pin = (screenKey: string, elementName: string, severity: "P1" | "P2" | "P3", platform: "ios" | "android"): CreateIssueBody => ({
    screenKey,
    target: "design",
    shape: "pin",
    x: 0.5,
    y: 0.25,
    elementName,
    body: `${elementName} is wrong`,
    severity,
    platform,
  });
  const reload = async () => {
    const [p] = await getDb().select().from(projects).where(eq(projects.id, project.id));
    project = p!;
  };
  const key = async () => (await getHubRow(project.id))!.key!;
  const call = (k: string, path: string[], init?: RequestInit) =>
    hubRoute(new Request(`${APP}/c/${k}/${path.join("/")}`, init), { params: Promise.resolve({ key: k, path }) });

  beforeAll(async () => {
    const db = getDb();
    const [p] = await db
      .insert(projects)
      .values({
        slug: newProjectSlug(),
        name: "Vitest hub (temporary)",
        figmaFileKey: "TEST",
        figmaFileName: "Test",
        figmaRootNodeId: "1:1",
        figmaUrl: "https://www.figma.com/design/TEST/",
        packageVersion: 1,
        packageId: `pkg_vitest_b14_${Date.now()}`,
        device: { width: 430, viewportHeight: 932 },
        status: "ready",
        platforms: ["ios", "android"],
      })
      .returning();
    project = p!;
    const [c] = await db.insert(categories).values({ projectId: project.id, key: "test", name: "Test", position: 0 }).returning();
    for (const [n, k] of KEYS.entries()) {
      await db.insert(screens).values({
        projectId: project.id,
        categoryId: c!.id,
        key: k,
        figmaNodeId: k.replace("-", ":"),
        figmaName: `Screen ${n}`,
        displayName: `SCREEN ${n}`,
        position: n,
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
    }
    const title = await createIssue(project, pin(KEYS[0]!, "Title", "P1", "ios"), "Ann");
    await updateIssue(project, title.number, { version: title.version, alsoOn: "android" }, "Ann");
    await createIssue(project, pin(KEYS[0]!, "Price", "P2", "ios"), "Ann");
    const c3 = await createIssue(project, pin(KEYS[1]!, "Button", "P3", "android"), "Ben");
    await updateIssue(project, c3.number, { version: c3.version, status: "resolved" }, "Ben");
    const dup = await createIssue(project, pin(KEYS[1]!, "Button again", "P3", "android"), "Ben");
    await updateIssue(project, dup.number, { version: dup.version, duplicateOf: c3.number }, "Ben");
  }, 60_000);

  afterAll(async () => {
    if (project) await getDb().delete(projects).where(eq(projects.id, project.id));
  }, 30_000);

  it("enable makes a 24-char key; disable and rotate cut access at once", async () => {
    expect((await getClaudeHubState(project, { appUrl: APP, isTeam: true })).enabled).toBe(false);
    await setHubAccess(project, "enable");
    const k1 = await key();
    expect(k1).toMatch(/^[2-9a-zA-Z]{24}$/);
    expect(k1).not.toBe(project.slug);
    const state = await getClaudeHubState(project, { appUrl: APP, isTeam: true });
    expect(state).toMatchObject({ enabled: true, url: `${APP}/c/${k1}/index.md` });
    expect((await getClaudeHubState(project, { appUrl: APP, isTeam: false })).url).toBeNull();
    const ok = await resolveHub(k1);
    expect(ok.ok && ok.project.id).toBe(project.id);
    expect((await getHubRow(project.id))!.lastUsedAt).not.toBeNull();

    await setHubAccess(project, "disable");
    expect(await resolveHub(k1)).toEqual({ ok: false, status: 404 });
    await setHubAccess(project, "enable");
    expect(await key()).toBe(k1); // enabling again keeps the link

    await setHubAccess(project, "rotate");
    const k2 = await key();
    expect(k2).not.toBe(k1);
    expect(await resolveHub(k1)).toEqual({ ok: false, status: 404 });
    expect((await resolveHub(k2)).ok).toBe(true);
    expect(await resolveHub("short")).toEqual({ ok: false, status: 404 });
  }, 30_000);

  it("renders every page as Markdown and JSON", async () => {
    const k = await key();
    const pages = ["index", "overview", "issues", "issue/1", "screen/940-1", "activity", "features", "rounds", "guide/rules", "guide/glossary", "guide/formats", "guide/catalogue"];
    for (const path of pages) {
      const r = await renderHub(project, k, APP, path, new URLSearchParams());
      expect(r?.kind, path).toBe("page");
      if (r?.kind !== "page") continue;
      expect(r.page.md, path).toContain("Format: snag-hub@1");
      expect(r.page.json.format).toBe("snag-hub@1");
    }
    const data = await renderHub(project, k, APP, "data", new URLSearchParams());
    expect(data?.kind).toBe("data");
    if (data?.kind === "data") {
      expect(claudeExportSchema.safeParse(data.json).success).toBe(true);
      expect(data.json.scope.mode).toBe("hub");
    }
    for (const missing of ["issue/999", "screen/999-1", "nope", "guide/nope", "issue/1/x"]) {
      expect(await renderHub(project, k, APP, missing, new URLSearchParams()), missing).toBeNull();
    }
  }, 60_000);

  it("filters issues by platform, severity, status, screen and since, and rejects bad values", async () => {
    const k = await key();
    const numbers = async (q: string) => {
      const r = await renderHub(project, k, APP, "issues", new URLSearchParams(q));
      return r?.kind === "page" ? (r.page.json.data as { issues: { number: number }[] }).issues.map((i) => i.number) : null;
    };
    // Open duplicates are listed (marked "duplicate of"), but not counted.
    expect(await numbers("")).toEqual([1, 2, 4]);
    expect(await numbers("platform=android")).toEqual([1, 4]);
    expect(await numbers("severity=P2")).toEqual([2]);
    const md = await renderHub(project, k, APP, "issues", new URLSearchParams());
    expect(md?.kind === "page" && md.page.md).toContain("· duplicate of SNAG-3 ·");
    expect(await numbers("status=resolved")).toEqual([3]);
    expect(await numbers("status=all&screen=940-2")).toEqual([3, 4]);
    expect(await numbers("status=all&since=2000-01-01")).toEqual([1, 2, 3, 4]);
    expect(await numbers("status=all&since=round-1")).toEqual([1, 2, 3, 4]);
    expect(await numbers("since=2999-01-01")).toEqual([]);
    await expect(renderHub(project, k, APP, "issues", new URLSearchParams("since=yesterday"))).rejects.toThrow(/since/);
    await expect(renderHub(project, k, APP, "issues", new URLSearchParams("since=round-9"))).rejects.toThrow(/round/);
  }, 60_000);

  it("hub, dashboard and ZIP report the same numbers", async () => {
    const k = await key();
    const dashboard = await getProjectStats(project);
    const index = await renderHub(project, k, APP, "index", new URLSearchParams());
    const overview = await renderHub(project, k, APP, "overview", new URLSearchParams());
    const zip = await loadClaudeData(project, parseExportFilter(new URLSearchParams("status=open")), { mode: "full", since: null, cards: true, screens: false }, { appUrl: APP, live: false });
    const zipStats = buildClaudeJson(zip).stats;
    expect(index?.kind === "page" && (index.page.json.data as { headline: { all: unknown } }).headline.all).toEqual(dashboard.counts);
    expect(overview?.kind === "page" && (overview.page.json.data as { counts: unknown }).counts).toEqual(dashboard.counts);
    expect(zipStats.counts).toEqual(dashboard.counts);
    expect(zipStats.byPlatform).toEqual(dashboard.byPlatform);
    expect(dashboard.counts.open).toBe(2);
    expect(dashboard.duplicates).toBe(1);
  }, 60_000);

  it("the route answers with noindex, cache and ETag headers, 304, 404 and 400", async () => {
    const k = await key();
    const res = await call(k, ["index.md"]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    const etag = res.headers.get("etag")!;
    expect((await call(k, ["index.md"], { headers: { "if-none-match": etag } })).status).toBe(304);
    const json = await call(k, ["issues.json"]);
    expect(((await json.json()) as { format: string }).format).toBe("snag-hub@1");
    expect((await call(k, ["data.json"])).status).toBe(200);
    expect((await call(k, ["data.md"])).status).toBe(404);
    expect((await call(k, ["issue", "999.md"])).status).toBe(404);
    expect((await call(k, ["issues.txt"])).status).toBe(404);
    expect((await call("X".repeat(24), ["index.md"])).status).toBe(404);
    const bad = await hubRoute(new Request(`${APP}/c/${k}/issues.md?since=nope`), { params: Promise.resolve({ key: k, path: ["issues.md"] }) });
    expect(bad.status).toBe(400);
  }, 60_000);

  it("rate-limits per bucket and minute", async () => {
    const bucket = `test:${project.id}`;
    const now = new Date("2026-12-10T10:00:30Z");
    expect((await overRateLimit(bucket, 2, now)).over).toBe(false);
    expect((await overRateLimit(bucket, 2, now)).over).toBe(false);
    const third = await overRateLimit(bucket, 2, now);
    expect(third).toEqual({ over: true, retryAfter: 30 });
    expect((await overRateLimit(bucket, 2, new Date("2026-12-10T10:01:01Z"))).over).toBe(false);
  }, 30_000);

  it("ticks wizard steps and flags a stale baseline", async () => {
    await setSetupStep(project, "project", true, "Ann");
    await setSetupStep(project, "hub", true, "Ann");
    await setSetupStep(project, "hub", false, "Ann");
    let state = await getClaudeHubState(project, { appUrl: APP, isTeam: false });
    expect(Object.keys(state.steps)).toEqual(["project"]);
    expect(state.steps.project?.by).toBe("Ann");
    expect(state).toMatchObject({ baseline: null, stale: false });

    await recordBaseline(project, new Date(), "Ann");
    state = await getClaudeHubState(project, { appUrl: APP, isTeam: false });
    expect(state).toMatchObject({ baseline: { round: 1, lastIssueNumber: 4, by: "Ann" }, newSinceBaseline: 0, stale: false });

    await createIssue(project, pin(KEYS[1]!, "Badge", "P2", "ios"), "Ann");
    state = await getClaudeHubState(project, { appUrl: APP, isTeam: false });
    expect(state).toMatchObject({ newSinceBaseline: 1, stale: true });

    await getDb().update(projects).set({ currentRound: 2 }).where(eq(projects.id, project.id));
    await reload();
    await recordBaseline(project, new Date(), null);
    expect(await getClaudeHubState(project, { appUrl: APP, isTeam: false })).toMatchObject({ newSinceBaseline: 0, stale: false, baseline: { round: 2 } });
    const [row] = await getDb().select().from(claudeHubs).where(eq(claudeHubs.projectId, project.id));
    expect(row!.setup.steps.project).toBeDefined();
  }, 60_000);
});
