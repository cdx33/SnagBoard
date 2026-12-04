import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { exportSchema } from "../shared/export-schema";
import { cleanup, importSample, passcode, SAMPLE_KEYS, unlock } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const NAME = "E2E Reviewer";
const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const [SPLASH, WELCOME, , CART] = SAMPLE_KEYS;

let slug = "";
const dashboardUrl = () => `/p/${slug}/dashboard`;
const tile = (page: Page, id: string) => page.getByTestId(`tile-${id}`);

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

async function rememberName(page: Page) {
  await page.context().addCookies([{ name: "snag_name", value: encodeURIComponent(NAME), domain: "localhost", path: "/" }]);
  await page.addInitScript((name) => window.localStorage.setItem("snag:name", name), NAME);
}

async function createIssue(page: Page, screenKey: string, elementName: string, body: string, severity: "P1" | "P2" | "P3") {
  const res = await page.request.post(`/api/p/${slug}/issues`, {
    headers: { origin: ORIGIN },
    data: { screenKey, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName, body, severity },
  });
  expect(res.status()).toBe(201);
}

async function download(page: Page, testId: string) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), text: await readFile(path, "utf8") };
}

test("import the sample, add issues and finish the first pass", async ({ page }) => {
  slug = await importSample(page, `E2E outputs ${Date.now()}`);
  await rememberName(page);
  await createIssue(page, WELCOME, "Header", "Header is the wrong colour,\nit should be indigo", "P1");
  await createIssue(page, CART, "Checkout", 'Button says "Pay", design says "Buy now"', "P2");
  for (const key of SAMPLE_KEYS) {
    const res = await page.request.post(`/api/p/${slug}/s/${key}/reviewed`, { headers: { origin: ORIGIN }, data: { reviewed: true } });
    expect(res.ok()).toBe(true);
  }
});

test("download each export from the dashboard", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  await expect(page.getByRole("region", { name: "Outputs" })).toBeVisible();

  const md = await download(page, "export-report");
  expect(md.name).toBe(`snag-report-${slug}.md`);
  expect(md.text).toContain("# Snag report — ");
  expect(md.text).toContain("<!-- snag-report@1 -->");
  expect(md.text).toContain("### SNAG-1 · P1 · ");
  expect(md.text).toContain("### SNAG-2 · P2 · ");
  expect(md.text).toContain(`/p/${slug}/s/${WELCOME}?issue=1`);
  expect(md.text).toContain(`/api/p/${slug}/issues/1/crop.png`);

  const csv = await download(page, "export-csv");
  expect(csv.name).toBe(`snag-issues-${slug}.csv`);
  expect(csv.text.charCodeAt(0)).toBe(0xfeff);
  expect(csv.text).toContain("Summary,Description,Priority,Labels,Snag ID,Screen,Figma link,Snag link,Image link");
  expect(csv.text).toContain(`,High,snag-${slug}-1,SNAG-1,`);
  expect(csv.text).toContain(`,Medium,snag-${slug}-2,SNAG-2,`);

  const json = await download(page, "export-json");
  expect(json.name).toBe(`snag-export-${slug}.json`);
  const parsed = exportSchema.parse(JSON.parse(json.text));
  expect(parsed.issues.map((i) => i.number)).toEqual([1, 2]);
  expect(parsed.screens).toHaveLength(4);

  const brief = await download(page, "export-brief");
  expect(brief.name).toBe(`snag-brief-${slug}.md`);
  expect(brief.text).toContain("# Snagboard brief — ");
  for (const key of SAMPLE_KEYS) expect(brief.text).toContain(`/api/p/${slug}/s/${key}/compare.png?tile=1`);
});

test("exports follow the dashboard filters and 'Copy link' copies the same URL", async ({ page, context }) => {
  await rememberName(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${dashboardUrl()}?severity=P1`);
  const href = await page.getByTestId("export-csv").getAttribute("href");
  expect(href).toBe(`/api/p/${slug}/export.csv?status=open&severity=P1`);
  const csv = await download(page, "export-csv");
  expect(csv.text).toContain("SNAG-1");
  expect(csv.text).not.toContain("SNAG-2");
  await page.getByRole("button", { name: "Copy link: Jira CSV" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${ORIGIN}${href}`);
});

test("crop.png and compare.png are cacheable PNGs", async ({ request }) => {
  const crop = await request.get(`/api/p/${slug}/issues/1/crop.png`);
  expect(crop.status()).toBe(200);
  expect(crop.headers()["content-type"]).toBe("image/png");
  expect(crop.headers()["cache-control"]).toBe("public, max-age=300");
  expect((await crop.body()).subarray(1, 4).toString()).toBe("PNG");

  const cmp = await request.get(`/api/p/${slug}/s/${WELCOME}/compare.png?tile=1`);
  expect(cmp.status()).toBe(200);
  expect(cmp.headers()["content-type"]).toBe("image/png");
  expect(Number(cmp.headers()["x-tile-count"])).toBeGreaterThanOrEqual(1);
  expect((await request.get(`/api/p/${slug}/s/${WELCOME}/compare.png?tile=99`)).status()).toBe(404);
  expect((await request.get(`/api/p/${slug}/s/${WELCOME}/compare.png?tile=0`)).status()).toBe(400);
  expect((await request.get(`/api/p/${slug}/issues/999/crop.png`)).status()).toBe(404);
});

test("paste Claude suggestions → preview with errors → add → accept one → it is open and counted", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 2");
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 0");

  const pin = (screenKey: string, elementName: string, extra: Record<string, unknown> = {}) => ({
    screenKey,
    target: "design",
    shape: "pin",
    x: 0.3,
    y: 0.2,
    elementName,
    body: `${elementName} looks different from the design.`,
    severity: "P2",
    ...extra,
  });
  const payload = {
    format: "snag-suggestions@1",
    project: slug,
    suggestions: [
      pin(WELCOME, "Title"),
      pin(WELCOME, "Subtitle", { shape: "box", w: 0.4, h: 0.05 }),
      pin(CART, "Total"),
      pin("999-9", "Ghost"), // unknown screen
      pin(SPLASH, "Hero", { target: "build" }), // no build shot yet
    ],
  };

  await page.getByRole("button", { name: "Paste Claude suggestions" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste Claude suggestions" });
  await dialog.getByLabel("Suggestions JSON").fill("```json\n" + JSON.stringify(payload) + "\n```");
  await dialog.getByRole("button", { name: "Check" }).click();
  await expect(dialog.getByRole("table", { name: "Suggestions preview" })).toBeVisible();
  await expect(dialog.getByTestId("suggestion-ok")).toHaveCount(3);
  await expect(dialog.getByTestId("suggestion-error")).toHaveCount(2);
  await expect(dialog).toContainText("999-9 isn't in this project");
  await expect(dialog).toContainText("has no build shot yet");
  await dialog.getByRole("button", { name: "Add 3 suggestions" }).click();
  await expect(dialog).toBeHidden();

  // Suggestions are not counted: Open stays 2, the Suggested tile shows 3.
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 3");
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 2");

  // Also not in the exports.
  const md = await page.request.get(`/api/p/${slug}/export.md?status=all`);
  expect(await md.text()).not.toContain("Subtitle");

  // The Suggested list is grouped by screen. Accept one in its thread.
  await tile(page, "suggested").click();
  const groups = page.getByTestId("suggested-groups");
  await expect(groups.getByRole("link")).toHaveCount(3);
  await groups.getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}\\?issue=\\d+`));
  // The button disappears optimistically: wait for the request before leaving the page.
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/accept") && r.ok()),
    page.getByRole("button", { name: "Accept", exact: true }).click(),
  ]);

  await page.goto(dashboardUrl());
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 3");
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 2");
  await expect(tile(page, "new")).toHaveAttribute("aria-label", "New this round: 3");
  const after = await page.request.get(`/api/p/${slug}/export.md`);
  expect(await after.text()).toMatch(/SNAG-3 · P2 · .* › (Title|Subtitle)/);
});

test("team: accept all suggestions on one screen", async ({ page }) => {
  await rememberName(page);
  await unlock(page);
  await page.goto(`${dashboardUrl()}?status=suggested`);
  const groups = page.getByTestId("suggested-groups");
  await expect(groups.getByRole("link")).toHaveCount(2);
  await groups.getByRole("button", { name: /Accept all on this screen/ }).first().click();
  await expect(groups.getByRole("link")).toHaveCount(1);
  await page.goto(dashboardUrl());
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 4");
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 1");
});

test("team: paste Jira keys → preview flags unknown numbers → chips show", async ({ page }) => {
  await rememberName(page);
  await unlock(page);
  await page.goto(dashboardUrl());
  await page.getByRole("button", { name: "Paste Jira keys" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste Jira keys" });
  await dialog.getByLabel("Jira keys").fill("#1 abc-123\n#2 ABC-124\n#99 ABC-9\nnot a line");
  await expect(dialog.getByRole("table", { name: "Jira keys preview" })).toContainText("No issue with this number");
  await expect(dialog.getByRole("list", { name: "Lines that can't be used" })).toContainText("not a line");
  await dialog.getByRole("button", { name: "Set 2 keys" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("list", { name: "Issues", exact: true })).toContainText("ABC-123");

  // hasJira filters the export.
  const withJira = await page.request.get(`/api/p/${slug}/export.md?hasJira=false`);
  const text = await withJira.text();
  expect(text).not.toContain("### SNAG-1 ·");
  expect(text).not.toContain("### SNAG-2 ·");
  expect(text).toContain("### SNAG-");
});

test("step view menu: paste suggestions and see them in the Issues list as suggested", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${SPLASH}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Paste Claude suggestions" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste Claude suggestions" });
  const payload = {
    format: "snag-suggestions@1",
    project: slug,
    suggestions: [{ screenKey: SPLASH, target: "design", shape: "box", x: 0.1, y: 0.1, w: 0.3, h: 0.1, elementName: "Splash logo", body: "Logo is smaller than in the design", severity: "P3" }],
  };
  await dialog.getByLabel("Suggestions JSON").fill(JSON.stringify(payload));
  await dialog.getByRole("button", { name: "Check" }).click();
  await dialog.getByRole("button", { name: "Add 1 suggestion" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("list", { name: "Issues on this screen" }).getByRole("button", { name: /^Issue #\d+: Splash logo/ })).toBeVisible();
});

test("write API: passcode header for suggestions and jiraKey, no passcode → 401/403", async ({ request }) => {
  const body = { format: "snag-suggestions@1", project: slug, suggestions: [{ screenKey: SPLASH, target: "design", shape: "pin", x: 0.1, y: 0.1, elementName: "Logo", body: "Logo is too small", severity: "P3" }] };
  // A script without the passcode and without an Origin header is refused.
  expect((await request.post(`/api/p/${slug}/suggestions`, { data: body })).status()).toBe(403);
  expect((await request.post(`/api/p/${slug}/suggestions`, { data: body, headers: { "x-snag-passcode": "wrong" } })).status()).toBe(401);
  const ok = await request.post(`/api/p/${slug}/suggestions`, { data: body, headers: { "x-snag-passcode": passcode } });
  expect(ok.status()).toBe(201);
  const created = (await ok.json()) as { created: { number: number; status: string; source: string }[] };
  expect(created.created[0]).toMatchObject({ status: "suggested", source: "claude" });

  const n = created.created[0]!.number;
  const patch = await request.patch(`/api/p/${slug}/issues/${n}`, { data: { jiraKey: "API-7" }, headers: { "x-snag-passcode": passcode } });
  expect(patch.status()).toBe(200);
  expect(((await patch.json()) as { issue: { jiraKey: string } }).issue.jiraKey).toBe("API-7");
  // Anything but jiraKey needs `version`.
  const noVersion = await request.patch(`/api/p/${slug}/issues/${n}`, { data: { severity: "P1" }, headers: { "x-snag-passcode": passcode } });
  expect(noVersion.status()).toBe(400);
  // jiraKey is team only: a browser link holder (same origin, no team cookie) is refused.
  const linkHolder = await request.patch(`/api/p/${slug}/issues/${n}`, { data: { jiraKey: "API-8" }, headers: { origin: ORIGIN } });
  expect(linkHolder.status()).toBe(401);
});
