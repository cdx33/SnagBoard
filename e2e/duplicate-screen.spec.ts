import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, onScreen, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B17 Mark screen as duplicate (SPEC §6.3) on the sample: Shift+D → pick the original → issues move → next screen
 * with an Undo toast; hidden from the step count, map ("+1 duplicate hidden" → Unhide), exports (listed once under
 * Hidden duplicate screens) and the dashboard card; the hidden screen's own URL shows a banner with Unhide.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const [SPLASH, WELCOME, PDP] = SAMPLE_KEYS;
let slug = "";

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const stepCount = (page: Page) => page.getByText(/^Step \d+ \/ \d+$/);

async function screenOfIssue(page: Page, n: number): Promise<string> {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  return ((await res.json()) as { issue: { screenKey: string } }).issue.screenKey;
}

async function markWelcome(page: Page, how: "shortcut" | "menu", move: boolean) {
  await page.goto(`/p/${slug}/s/${WELCOME}`);
  await onScreen(page, WELCOME);
  await expect(stepCount(page)).toHaveText("Step 2 / 4");
  if (how === "shortcut") {
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("Shift+D");
  } else {
    await page.getByRole("button", { name: /^Screen menu/ }).click();
    await page.getByTestId("screen-menu-duplicate").click();
  }
  const dialog = page.getByTestId("mark-duplicate-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("dup-candidate").filter({ hasText: "SPLASH SCREEN" })).toBeVisible();
  await dialog.getByPlaceholder("Search screens").fill("splash");
  await dialog.locator(`[data-testid="dup-candidate"][data-key="${SPLASH}"]`).click();
  if (move) await expect(dialog.getByTestId("dup-move")).toBeChecked();
  else await dialog.getByTestId("dup-keep").check();
  await dialog.getByPlaceholder(/Why it's a duplicate/).fill("Exported twice");
  await dialog.getByTestId("dup-save").click();
  await expect(dialog).toHaveCount(0);
}

test("setup: import and an issue on the welcome screen", async ({ page }) => {
  slug = await importSample(page, `E2E duplicate screen ${Date.now()}`);
  await rememberName(page);
  await createIssue(page, slug, WELCOME, "Header", "Header should be indigo", "P1");
});

test("Shift+D hides the screen, moves its issue, goes to the next screen; Undo puts both back", async ({ page }) => {
  await rememberName(page);
  await markWelcome(page, "shortcut", true);

  await expect(page).toHaveURL(new RegExp(`/s/${PDP}`));
  await expect(page.getByText(/Hidden as duplicate of SPLASH SCREEN/).first()).toBeVisible();
  await expect(stepCount(page)).toHaveText("Step 2 / 3");
  await expect.poll(() => screenOfIssue(page, 1)).toBe(SPLASH);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}`));
  await expect(page.getByText(/Screen is back with 1 issue/)).toBeVisible();
  await expect(stepCount(page)).toHaveText("Step 2 / 4");
  await expect.poll(() => screenOfIssue(page, 1)).toBe(WELCOME);
});

test("the map collapses it under the original ('+1 duplicate hidden') and Unhide restores it; moved issues stay", async ({ page }) => {
  await rememberName(page);
  await markWelcome(page, "menu", true);
  await expect.poll(() => screenOfIssue(page, 1)).toBe(SPLASH);

  await page.keyboard.press("m");
  const map = page.getByRole("dialog", { name: /Map/ });
  await expect(map).toBeVisible();
  await map.getByTestId("map-dups").click();
  await page.getByTestId("map-unhide").click();
  await expect(page.getByText("Screen is visible again")).toBeVisible();
  await expect(stepCount(page)).toHaveText(/Step \d+ \/ 4/);
  // A plain Unhide keeps moved issues on the original.
  expect(await screenOfIssue(page, 1)).toBe(SPLASH);
});

test("kept issues stay hidden with the screen; exports list it once; the dashboard card and the banner unhide it", async ({ page }) => {
  await rememberName(page);
  await createIssue(page, slug, WELCOME, "Button", "Button corners should be 8 px", "P3");
  await markWelcome(page, "shortcut", false);
  await expect(page).toHaveURL(new RegExp(`/s/${PDP}`));

  const md = await (await page.request.get(`/api/p/${slug}/export.md`)).text();
  expect(md.match(/## Hidden duplicate screens/g)).toHaveLength(1);
  expect(md).toMatch(new RegExp(`- WELCOME.* → duplicate of SPLASH SCREEN · \\S+/s/${WELCOME} · Note: Exported twice`));
  expect(md).not.toContain("Button corners should be 8 px");
  expect(md).toContain("Header should be indigo");
  const json = (await (await page.request.get(`/api/p/${slug}/export.json`)).json()) as { screens: { key: string }[]; hiddenScreens: { key: string }[] };
  expect(json.screens.map((s) => s.key)).not.toContain(WELCOME);
  expect(json.hiddenScreens.map((s) => s.key)).toEqual([WELCOME]);

  await page.goto(`/p/${slug}/dashboard`);
  const card = page.getByTestId("hidden-screens-card");
  await expect(card).toContainText("duplicate of");
  await expect(card).toContainText("Exported twice");

  // Its own URL still opens it, with a banner.
  await card.getByRole("link", { name: "View" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}`));
  const banner = page.getByTestId("hidden-banner");
  await expect(banner).toContainText("Hidden as duplicate of SPLASH SCREEN");
  await banner.getByTestId("banner-unhide").click();
  await expect(banner).toHaveCount(0);
  await expect(stepCount(page)).toHaveText("Step 2 / 4");
  await page.goto(`/p/${slug}/dashboard`);
  await expect(page.getByTestId("hidden-screens-card")).toHaveCount(0);
});
