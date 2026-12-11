import { expect, test, type Page } from "@playwright/test";
import { at, cleanup, importSample, passcode, pasteImage, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B10 inspect & polish: hover Inspector, Alt measure, colour picker copy + toast, overlay Align persistence,
 * issue type in the exports, thread keyboard.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

// PDP (101-4): 430 × 2000. "Price" text (40, 624, 200 × 16), white Gotham Medium 14/16 ls 1, inside a "Price" layer
// (24, 616, 382 × 24). Nearest boxes: "Product title" layer above (bottom 600), "Add to bag" layer below (top 660).
const KEY = SAMPLE_KEYS[2];
const PRICE = { x: 140 / 430, y: 632 / 2000 };
const BUILD_FILL = "#542338";

let slug = "";
const stepUrl = () => `/p/${slug}/s/${KEY}`;

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

async function hoverPrice(page: Page, target: "design" | "build" = "design") {
  const p = await at(page, target, PRICE.x, PRICE.y);
  await page.mouse.move(p.x - 4, p.y);
  await page.mouse.move(p.x, p.y, { steps: 2 });
}

async function scrollToPrice(page: Page) {
  // Price sits a third of the way down a tall screen: bring it into view at 100 % zoom.
  const p = await at(page, "design", PRICE.x, PRICE.y);
  await page.mouse.move(p.x, Math.min(p.y, 400));
  await page.locator('[data-pane="design"]').evaluate((el, y) => el.scrollBy({ top: y, behavior: "instant" }), Math.max(0, p.y - 400));
}

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E inspect ${Date.now()}`);
});

test("hover inspect fills the Inspector and highlights the colour row", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  const inspector = page.getByTestId("inspector");
  await expect(inspector).toContainText("Hover the design to inspect");
  await scrollToPrice(page);
  await hoverPrice(page);
  await expect(page.getByTestId("inspector-name")).toHaveText("Price");
  await expect(page.getByTestId("inspector-font")).toContainText("Gotham Medium");
  await expect(page.getByTestId("inspector-size")).toContainText("14/16");
  await expect(page.getByTestId("inspector-hex")).toHaveText("#FFFFFF");
  await expect(page.getByTestId("inspect-outline")).toBeVisible();
  await expect(page.locator("button[data-inspected]", { hasText: "#FFFFFF" }).first()).toBeAttached();
});

test("Alt + hover measures to the neighbours and the frame edges", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  await scrollToPrice(page);
  await hoverPrice(page);
  await page.keyboard.down("Alt");
  await hoverPrice(page);
  const label = (side: string) => page.locator(`[data-testid="measure-label"][data-side="${side}"]`);
  await expect(label("top")).toHaveText("24");
  await expect(label("bottom")).toHaveText("20");
  await expect(label("left")).toHaveText("40");
  await expect(label("left")).toHaveAttribute("data-to", "edge");
  await expect(label("right")).toHaveText("190");
  await expect(page.getByTestId("inspector-edges")).toContainText("← 40");
  await page.keyboard.up("Alt");
  await expect(page.getByTestId("measure-label")).toHaveCount(0);
});

test("colour picker: click copies the hex with a toast, Shift+click the spec line", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await rememberName(page);
  await page.goto(stepUrl());
  await pasteImage(page, 430, 2000, BUILD_FILL);
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await scrollToPrice(page);

  await page.keyboard.press("i");
  await expect(page.getByRole("button", { name: "Colour picker" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("inspector")).toContainText("Colour picker");

  // Build: pixel colour vs the design's expected colour.
  await hoverPrice(page, "build");
  await expect(page.getByTestId("inspector")).toContainText(BUILD_FILL);
  await expect(page.getByTestId("inspector-match")).toHaveAttribute("data-match", "mismatch");
  const issuesBefore = await page.request.get(`/api/p/${slug}/issues?screen=${KEY}`).then((r) => r.json() as Promise<{ issues: unknown[] }>);
  let p = await at(page, "build", PRICE.x, PRICE.y);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByText(`Copied ${BUILD_FILL}`)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BUILD_FILL);
  await expect(page.getByRole("dialog", { name: "New comment" })).toHaveCount(0);

  // Design: the element's colour; Shift+click: the spec line.
  p = await at(page, "design", PRICE.x, PRICE.y);
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("#FFFFFF");
  await page.keyboard.down("Shift");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Shift");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Gotham Medium 14/16 · ls 1 · #FFFFFF");

  // The picker never creates comments.
  const issuesAfter = await page.request.get(`/api/p/${slug}/issues?screen=${KEY}`).then((r) => r.json() as Promise<{ issues: unknown[] }>);
  expect(issuesAfter.issues.length).toBe(issuesBefore.issues.length);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Comment", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("overlay Align: nudges persist after reload, Reset clears them", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("o");
  const stage = page.locator('[data-canvas-target="build"]');
  await expect(stage).toHaveAttribute("data-overlay-dx", "0");

  await page.getByRole("button", { name: "Align", exact: true }).click();
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/build-shots/") && r.ok());
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(stage).toHaveAttribute("data-overlay-dx", "3");
  await expect(stage).toHaveAttribute("data-overlay-dy", "10");
  // Arrows moved the shot, not the screen.
  await expect(page).toHaveURL(new RegExp(`/s/${KEY}`));
  await saved;
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Align", exact: true })).toHaveAttribute("aria-pressed", "false");

  await page.reload();
  await expect(page.locator('[data-canvas-target="build"]')).toHaveAttribute("data-overlay-dx", "3");
  await expect(page.locator('[data-canvas-target="build"]')).toHaveAttribute("data-overlay-dy", "10");

  const reset = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/build-shots/") && r.ok());
  await page.getByRole("button", { name: "Align", exact: true }).click();
  await page.getByRole("region", { name: "Align" }).getByRole("button", { name: "Reset" }).click();
  await reset;
  await expect(page.locator('[data-canvas-target="build"]')).toHaveAttribute("data-overlay-dx", "0");
  await page.keyboard.press("o");
});

test("Expected (clicked) and the detected type on a new issue reach the exports", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  // Expected is read from the annotations at click time: wait until they are loaded.
  await expect(page.getByRole("region", { name: "Fonts" }).first()).toBeVisible();
  await scrollToPrice(page);
  const p = await at(page, "design", PRICE.x, PRICE.y);
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  // B17: Expected is offered for the text element (font + colour) and attached only on click.
  const suggestion = draft.getByTestId("draft-expected-suggestion");
  await expect(suggestion).toContainText("Gotham Medium 14/16 · ls 1");
  await expect(suggestion).toContainText("#FFFFFF");
  await suggestion.click();
  await expect(draft.getByTestId("draft-expected")).toContainText("Gotham Medium 14/16 · ls 1");
  // The type is detected from the description ("colour").
  await draft.getByLabel("Describe the issue").fill("Price is the wrong colour");
  await expect(draft.getByTestId("draft-type")).toHaveAttribute("data-type", "colour");
  await expect(draft.getByTestId("draft-type")).toHaveAttribute("data-auto", "true");
  // The list shows the issue before the save finishes: wait for the server's answer.
  const created = page.waitForResponse((r) => r.request().method() === "POST" && /\/issues$/.test(new URL(r.url()).pathname) && r.ok());
  await page.keyboard.press("ControlOrMeta+Enter");
  await created;
  await expect(draft).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Issues on this screen" })).toContainText("Price is the wrong colour", { timeout: 15_000 });

  const md = await (await page.request.get(`/api/p/${slug}/export.md`)).text();
  expect(md).toContain("- **Type:** Colour");
  expect(md).toContain("- **Expected (from Figma):** Gotham Medium 14/16 · ls 1 · #FFFFFF");
  const csv = await (await page.request.get(`/api/p/${slug}/export.csv`)).text();
  expect(csv).toContain(",Medium,Colour,");
  const md2 = await (await page.request.get(`/api/p/${slug}/export.md?type=font`)).text();
  expect(md2).not.toContain("Price is the wrong colour");
});

test("thread keyboard: 1/2/3 set severity, E resolves", async ({ page }) => {
  await rememberName(page);
  await page.goto(`${stepUrl()}?issue=1`);
  const thread = page.getByRole("dialog", { name: "Issue #1" });
  await expect(thread).toBeVisible();
  // Back to back, without waiting: the second edit must not go out with a stale version (409).
  const conflicts: number[] = [];
  page.on("response", (r) => {
    if (r.request().method() === "PATCH" && r.status() === 409) conflicts.push(r.status());
  });
  await page.keyboard.press("1");
  await page.keyboard.press("e");
  await expect
    .poll(async () => {
      const issue = (await (await page.request.get(`/api/p/${slug}/issues/1`)).json()) as { issue: { severity: string; status: string } };
      return `${issue.issue.severity} ${issue.issue.status}`;
    })
    .toBe("P1 resolved");
  expect(conflicts).toEqual([]);
});
