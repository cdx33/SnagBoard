import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, onScreen, ORIGIN, passcode, rememberName, review, SAMPLE_KEYS } from "./helpers";

/**
 * B13 visual audit (opt-in: UX_REVIEW=1). Walks the sample through the main moments of a project at 1440 px and
 * captures the dashboard, step view, map, thread, features page, help and tour into UX_OUT
 * (default docs/ux-review/b13-after; the "before" set was taken with UX_OUT=docs/ux-review/b13-before).
 */
test.skip(!passcode || !process.env.UX_REVIEW, "UX_REVIEW=1 and TEAM_PASSCODE needed");
test.describe.configure({ mode: "serial", timeout: 240_000 });

const OUT = path.resolve(__dirname, "..", process.env.UX_OUT ?? "docs/ux-review/b13-after");
const [SPLASH, WELCOME, PDP, CART] = SAMPLE_KEYS;
let slug = "";

test.beforeAll(async ({ request }) => {
  await cleanup(request);
  await mkdir(OUT, { recursive: true });
});
test.afterAll(async ({ request }) => cleanup(request));
test.use({ viewport: { width: 1440, height: 900 } });

async function shot(page: Page, name: string, fullPage = false) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
}

async function pasteShot(page: Page) {
  await page.evaluate(async () => {
    const src = document.querySelector<HTMLImageElement>('img[alt="Design"]')!;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src.src;
    await img.decode();
    const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 4, 4, img.naturalWidth * 0.99, img.naturalHeight * 0.99);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.getByText("Build shot added")).toBeVisible({ timeout: 30_000 });
}

const team = { origin: ORIGIN, "x-snag-passcode": passcode };

test("audit a project from import to round 2", async ({ page }) => {
  slug = await importSample(page, `UX B13 ${Date.now()}`, ["ios", "android"]);
  await rememberName(page);

  // Fresh project.
  await page.goto(`/p/${slug}/dashboard`);
  await shot(page, "01-dashboard-fresh", true);
  await page.goto(`/p/${slug}/s/${SPLASH}?platform=ios`);
  await onScreen(page, SPLASH);
  await shot(page, "02-step-fresh");

  // Some work: build shots on the PDP, issues, suggestions.
  for (const platform of ["ios", "android"] as const) {
    await page.goto(`/p/${slug}/s/${PDP}?platform=${platform}`);
    await onScreen(page, PDP);
    await pasteShot(page);
  }
  await createIssue(page, slug, PDP, "Price", "Price colour is darker than the design.", "P1", "ios");
  await createIssue(page, slug, PDP, "Add to bag", "Button corners are square.", "P2", "ios");
  await createIssue(page, slug, CART, "Total", "Total is missing the currency.", "P3", "android");
  const suggestion = (screenKey: string, elementName: string) => ({
    screenKey,
    target: "design",
    shape: "pin",
    x: 0.3,
    y: 0.3,
    elementName,
    body: `${elementName} looks different from the design.`,
    severity: "P2",
  });
  const res = await page.request.post(`/api/p/${slug}/suggestions`, {
    headers: team,
    data: { format: "snag-suggestions@1", project: slug, suggestions: [suggestion(WELCOME, "Title"), suggestion(WELCOME, "Subtitle")] },
  });
  expect(res.ok()).toBe(true);

  await page.goto(`/p/${slug}/s/${PDP}?platform=ios`);
  await onScreen(page, PDP);
  await shot(page, "03-step-with-pins");
  await page.goto(`/p/${slug}/s/${PDP}?platform=ios&issue=1`);
  await onScreen(page, PDP);
  await expect(page.getByTestId("issue-timeline")).toContainText("Logged");
  await shot(page, "04-thread");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Map" }).first().click();
  await expect(page.getByRole("dialog", { name: "Map" })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "05-map");
  await page.keyboard.press("Escape");

  // First pass done on both platforms.
  for (const key of SAMPLE_KEYS) for (const p of ["ios", "android"] as const) await review(page, slug, key, p);
  await page.goto(`/p/${slug}/dashboard`);
  await shot(page, "06-dashboard-after-first-pass", true);

  // Round 2.
  const r = await page.request.post(`/api/p/${slug}/rounds`, { headers: team, data: { fromRound: 1 } });
  expect(r.ok()).toBe(true);
  await page.goto(`/p/${slug}/dashboard`);
  await shot(page, "07-dashboard-round-2", true);
  await page.keyboard.press("?");
  await page.waitForTimeout(500);
  await shot(page, "08-dashboard-help");
  await page.keyboard.press("Escape");

  await page.goto(`/p/${slug}/features`);
  await shot(page, "09-features", true);

  await page.goto(`/p/${slug}/s/${WELCOME}?platform=ios`);
  await onScreen(page, WELCOME);
  await page.evaluate(() => localStorage.removeItem("snag:tour"));
  await page.reload();
  await expect(page.getByTestId("tour")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "10-tour.png") });
});
