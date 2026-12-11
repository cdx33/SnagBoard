import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { cleanup, createIssue, importSample, ORIGIN, passcode, pasteImage, rememberName, review, SAMPLE_KEYS, unlock } from "./helpers";

/** B14: Getting started guide, Set up Claude project (baseline + live hub), visual facts, Copy card (SPEC §8.6, §8.7, §9.3, §9.4). */

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 180_000 });

const [, WELCOME, , CART] = SAMPLE_KEYS;
let slug = "";
const dashboardUrl = () => `/p/${slug}/dashboard`;
const wizard = (page: Page) => page.getByTestId("setup-claude");

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("visitors see the Getting started guide above the unlock form", async ({ page }) => {
  await page.goto("/?guide=claude");
  const guide = page.getByTestId("getting-started");
  await expect(guide).toBeVisible();
  await expect(guide.getByTestId("guide-title")).toHaveText("Set up Claude");
  await expect(guide.getByTestId("guide-project-link")).toBeVisible();
  await expect(guide.getByTestId("guide-open-setup")).toHaveCount(0);
  await guide.getByTestId("guide-project-link").fill("https://x.test/p/abcdefghjkmn/dashboard");
  await expect(guide.getByTestId("guide-open-setup")).toHaveAttribute("href", "/p/abcdefghjkmn/dashboard?setup=claude");
  await expect(page.getByLabel("Team passcode")).toBeVisible();
});

test("team: guide navigation, live prompt field, Mark done survives a reload, deep links", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto("/");
  await page.evaluate(() => window.localStorage.removeItem("snag:guide"));
  await unlock(page);
  const guide = page.getByTestId("getting-started");
  await expect(guide.getByTestId("guide-title")).toHaveText("Prepare");
  await expect(guide).toContainText("Step 1 of 7");
  await expect(guide.getByTestId("guide-back")).toBeDisabled();

  await guide.getByTestId("guide-next").click();
  await expect(guide.getByTestId("guide-title")).toHaveText("Integrations → catalogue CSV");
  await expect(page).toHaveURL(/\?guide=integrations$/);
  await guide.getByTestId("guide-copy-use04").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("NEVER include API keys, tokens, secrets, passwords");

  await guide.getByTestId("guide-next").click();
  await expect(guide.getByTestId("guide-title")).toHaveText("Make the design package");
  const prompt = guide.getByTestId("guide-copy-use01-text");
  await expect(prompt).toHaveText("Run prompts/USE-01-make-package.md for: <figma link to a page or section>");
  await guide.getByTestId("guide-figma-link").fill("https://www.figma.com/design/AbC123/App");
  await expect(guide.getByTestId("guide-figma-warning")).toContainText("no node-id");
  await guide.getByTestId("guide-figma-link").fill("https://www.figma.com/design/AbC123/App?node-id=12-34");
  await expect(guide.getByTestId("guide-figma-warning")).toHaveCount(0);
  await expect(prompt).toHaveText("Run prompts/USE-01-make-package.md for: https://www.figma.com/design/AbC123/App?node-id=12-34");

  await guide.getByTestId("guide-mark-done").click();
  await expect(guide.getByTestId("guide-dot-package")).toHaveAttribute("data-done", "true");
  await guide.getByTestId("guide-back").click();
  await expect(guide.getByTestId("guide-title")).toHaveText("Integrations → catalogue CSV");
  await guide.getByTestId("guide-dot-import").click();
  await expect(guide.getByTestId("guide-demo")).toHaveAttribute("href", "/import?demo=1");

  await page.reload();
  await expect(guide.getByTestId("guide-title")).toHaveText("Import");
  await expect(guide.getByTestId("guide-dot-package")).toHaveAttribute("data-done", "true");
  await expect(guide).toContainText("1 of 7 done");

  await page.goto("/?guide=snag");
  await expect(guide.getByTestId("guide-title")).toHaveText("Snag");
  await guide.getByTestId("guide-shortcuts").click();
  await expect(page.getByRole("dialog", { name: "Tools & shortcuts" })).toBeVisible();
  await expect(page.getByTestId("help-getting-started")).toHaveAttribute("href", "/?guide=prepare");
});

test("set up: import the sample, two issues, first pass done", async ({ page }) => {
  slug = await importSample(page, `E2E hub ${Date.now()}`);
  await rememberName(page);
  await createIssue(page, slug, WELCOME, "Header", "Header is the wrong colour", "P1");
  await createIssue(page, slug, CART, "Checkout", 'Button says "Pay", design says "Buy now"', "P2");
  for (const key of SAMPLE_KEYS) await review(page, slug, key);
});

test("link holders see 'Ask your team' instead of the hub key", async ({ page }) => {
  await rememberName(page);
  await page.goto(`${dashboardUrl()}?setup=claude`);
  await wizard(page).getByTestId("setup-step-hub").click();
  await expect(wizard(page).getByTestId("hub-ask-team")).toContainText("Ask your team to enable the live hub");
  await expect(wizard(page).getByTestId("hub-enable")).toHaveCount(0);
});

test("Set up Claude project: ticks, baseline ZIP, stale hint, live hub with Test hub, rotate", async ({ page }) => {
  await unlock(page);
  await rememberName(page);
  await page.goto(dashboardUrl());
  await expect(page.getByTestId("claude-chip")).toHaveText(/Set up Claude · 0\/5/);
  await page.getByTestId("setup-claude-outputs").click();
  const w = wizard(page);
  await expect(w.getByTestId("setup-panel-project")).toBeVisible();
  await expect(w.getByTestId("copy-project-name-text")).toContainText("— snags");
  await w.getByTestId("setup-done").click();
  await expect(w.getByTestId("setup-step-project")).toHaveAttribute("data-done", "true");

  // Instructions: placeholder until the hub is on.
  await w.getByTestId("setup-next").click();
  await expect(w.getByTestId("instructions-no-hub")).toBeVisible();
  await expect(w.getByTestId("copy-instructions-text")).toHaveValue(/<hub index URL/);

  // Baseline: estimate, flat file list, download records it.
  await w.getByTestId("setup-next").click();
  await expect(w.getByTestId("baseline-estimate")).toContainText("tokens");
  await expect(w.getByTestId("baseline-files")).toContainText("SNAG-1.png");
  await expect(w.getByTestId("baseline-last")).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent("download"), w.getByTestId("baseline-download").click()]);
  expect(dl.suggestedFilename()).toMatch(/-baseline-\d{8}-\d{4}\.zip$/);
  const zip = await JSZip.loadAsync(await readFile(await dl.path()));
  const names = Object.keys(zip.files).sort();
  expect(names).toEqual(["README.md", "SNAG-1.png", "SNAG-2.png", "activity.md", "data.json", "issues.md", "overview.md", "tasks.md"]);
  await expect(w.getByTestId("baseline-last")).toBeVisible({ timeout: 10_000 });
  await expect(w.getByTestId("baseline-stale")).toHaveCount(0);

  // Hub: enable, Test hub.
  await w.getByTestId("setup-next").click();
  await w.getByTestId("hub-enable").click();
  const url = (await w.getByTestId("copy-hub-url-text").textContent())!;
  expect(url).toMatch(new RegExp(`^${ORIGIN}/c/[2-9a-zA-Z]{24}/index\\.md$`));
  await w.getByTestId("hub-test").click();
  await expect(w.getByTestId("hub-test-result")).toContainText(/Reachable as Claude-User · robots.txt allows it · index ≈ [\d,]+ tokens · 2 open issues/);
  await w.getByTestId("setup-done").click();

  // Instructions now carry the hub URL.
  await w.getByTestId("setup-step-instructions").click();
  await expect(w.getByTestId("copy-instructions-text")).toHaveValue(new RegExp(url.replace(/[.]/g, "\\.")));

  // Every hub page answers, Markdown and JSON.
  const root = url.replace(/index\.md$/, "");
  for (const p of ["index", "overview", "issues", "issue/1", `screen/${WELCOME}`, "activity", "features", "rounds", "guide/rules", "guide/glossary", "guide/formats", "guide/catalogue"]) {
    for (const ext of ["md", "json"]) {
      const res = await page.request.get(`${root}${p}.${ext}`);
      expect(res.status(), `${p}.${ext}`).toBe(200);
      expect(res.headers()["x-robots-tag"]).toContain("noindex");
    }
  }
  expect((await page.request.get(`${root}data.json`)).status()).toBe(200);
  const p1 = await (await page.request.get(`${root}issues.md?severity=P1`)).text();
  expect(p1).toContain("SNAG-1 · P1");
  expect(p1).not.toContain("SNAG-2 ·");

  // A new issue makes the baseline stale.
  await createIssue(page, slug, CART, "Total", "Total is bold in the design", "P3");
  await w.getByTestId("setup-step-baseline").click();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByTestId("claude-stale")).toHaveText("1 new issue since baseline — refresh?");

  // Rotate: the old link stops working.
  await page.goto(`${dashboardUrl()}?setup=claude`);
  await wizard(page).getByTestId("setup-step-hub").click();
  page.once("dialog", (d) => void d.accept());
  await wizard(page).getByTestId("hub-rotate").click();
  await expect(wizard(page).getByTestId("copy-hub-url-text")).not.toHaveText(url);
  expect((await page.request.get(url)).status()).toBe(404);

  // Tick the rest: the chip says Claude set up ✓.
  for (const s of ["instructions", "baseline", "question"]) {
    await wizard(page).getByTestId(`setup-step-${s}`).click();
    await wizard(page).getByTestId("setup-done").click();
    await expect(wizard(page).getByTestId(`setup-step-${s}`)).toHaveAttribute("data-done", "true");
  }
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("claude-chip")).toHaveText(/Claude set up ✓/);
});

test("step ⋯ menu opens Set up Claude project", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${WELCOME}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByTestId("menu-setup-claude").click();
  await expect(wizard(page)).toBeVisible();
});

test("a build issue on a pasted shot shows Measured; Copy card for Claude copies or downloads", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${CART}`);
  await pasteImage(page, 430, 932, "#3366cc");
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  const shots = (await (await page.request.get(`/api/p/${slug}/s/${CART}/build-shots`)).json()) as { buildShots: { id: string }[] };
  const res = await page.request.post(`/api/p/${slug}/issues`, {
    headers: { origin: ORIGIN },
    data: { screenKey: CART, target: "build", buildShotId: shots.buildShots[0]!.id, shape: "box", x: 0.2, y: 0.3, w: 0.3, h: 0.1, elementName: "Banner", body: "Banner colour is wrong", severity: "P2", platform: "ios" },
  });
  expect(res.status()).toBe(201);
  const { issue } = (await res.json()) as { issue: { number: number } };

  await expect
    .poll(async () => ((await (await page.request.get(`/api/p/${slug}/issues/${issue.number}`)).json()) as { issue: { visualFacts: unknown } }).issue.visualFacts, { timeout: 30_000 })
    .not.toBeNull();
  await page.goto(`/p/${slug}/s/${CART}?issue=${issue.number}`);
  await expect(page.getByTestId("issue-measured")).toContainText(/#3366CC/i);

  // Headless Chromium may refuse image clipboard writes: then the card is downloaded instead.
  await page.getByTestId("copy-card").click();
  const toast = page.getByText(/Card copied|downloaded SNAG-\d+\.png/).first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
});

test("Set up Claude project fits a 1280 px window; robots.txt opens only /c/ to Claude-User; Test hub is honest", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await unlock(page);
  // A long production address (custom domain) must not widen the dialog.
  await page.route(`**/api/p/${slug}/claude-hub`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as { url: string | null };
    if (body.url) body.url = body.url.replace(ORIGIN, "https://snagboard-design-review.example-company-name.vercel.app");
    await route.fulfill({ response: res, json: body });
  });
  await page.goto(`${dashboardUrl()}?setup=claude`);
  const dialog = wizard(page);
  await expect(dialog).toBeVisible();
  const fits = async () => {
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(1280);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const id of ["setup-next"]) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b!.x + b!.width).toBeLessThanOrEqual(box!.x + box!.width);
    }
  };
  await dialog.getByTestId("setup-step-instructions").click();
  await fits();
  await expect(dialog.getByTestId("copy-instructions")).toBeVisible();
  const copy = await dialog.getByTestId("copy-instructions").boundingBox();
  expect(copy!.x + copy!.width).toBeLessThanOrEqual(1280);

  await dialog.getByTestId("setup-step-hub").click();
  if (await dialog.getByTestId("hub-enable").count()) await dialog.getByTestId("hub-enable").click();
  await expect(dialog.getByTestId("copy-hub-url")).toBeVisible();
  await fits();
  await dialog.getByTestId("setup-step-project").click();
  await fits();

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("User-Agent: Claude-User\nUser-Agent: ChatGPT-User\nUser-Agent: Perplexity-User\nAllow: /c/\nDisallow: /");
  expect(robots).toContain("User-Agent: *\nDisallow: /");

  await dialog.getByTestId("setup-step-hub").click();
  await dialog.getByTestId("hub-test").click();
  await expect(dialog.getByTestId("hub-test-result")).toContainText("Reachable as Claude-User");
  await expect(dialog.getByTestId("hub-troubleshoot")).toBeVisible();
});
