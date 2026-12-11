import { expect, test, type Locator, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, NAME, onScreen, ORIGIN, passcode, pasteImage, rememberName, SAMPLE_KEYS, nameElement } from "./helpers";

/**
 * B10.1 control audit (SPEC §6.1): every control of the step view's top bar, toolbar, Align panel, review flow,
 * help and tips is used here and its result checked. Two-platform project; iOS build shots on the first three
 * screens, Android only on the first.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const [SPLASH, WELCOME, PDP, CART] = SAMPLE_KEYS;
let slug = "";
const stepUrl = (key: string, q = "") => `/p/${slug}/s/${key}${q}`;

const platformToggle = (page: Page) => page.getByRole("radiogroup", { name: "Platform" }).first();
const shown = (page: Page, label: "iOS" | "Android") =>
  expect(platformToggle(page).getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
const pill = (page: Page, label: "iOS" | "Android") => page.getByRole("button", { name: `Reviewed on ${label}` });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Canvas tools" });
const tool = (page: Page, name: string) => toolbar(page).getByRole("button", { name, exact: true });
const compare = (page: Page, mode: "Side by side" | "Overlay") => page.getByRole("radiogroup", { name: "Compare mode" }).getByRole("radio", { name: mode });
const alignPanel = (page: Page) => page.getByRole("region", { name: "Align" });
const buildStage = (page: Page) => page.locator('[data-canvas-target="build"]');
const marker = (page: Page, n: number) => page.getByTestId("screen-canvas").getByRole("button", { name: new RegExp(`^Issue #${n}:`) }).first();
const modeChip = (page: Page) => page.getByTestId("mode-chip");

/** Hovers until the tooltip shows (a hover that lands before hydration never opens one), then checks its text. */
async function expectTooltip(page: Page, target: Locator, text: string, exact = true) {
  let dx = 4;
  await expect(async () => {
    await page.mouse.move(5, 300);
    await target.hover({ position: { x: (dx = (dx % 12) + 2), y: 8 } });
    const tip = page.getByRole("tooltip").filter({ hasText: text }).first();
    if (exact) await expect(tip).toHaveText(text, { timeout: 1500 });
    else await expect(tip).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

async function open(page: Page, key: string, q = "?platform=ios") {
  await rememberName(page);
  await page.goto(stepUrl(key, q));
  await onScreen(page, key);
}

async function reviewedOnServer(page: Page, key: string) {
  const res = await page.request.get(`/api/p/${slug}/screens`);
  const { screens } = (await res.json()) as { screens: { key: string; reviewed: { ios: unknown; android: unknown } }[] };
  const s = screens.find((x) => x.key === key)!;
  return { ios: s.reviewed.ios !== null, android: s.reviewed.android !== null };
}

async function setReviewed(page: Page, key: string, platform: "ios" | "android", reviewed: boolean) {
  const res = await page.request.post(`/api/p/${slug}/s/${key}/reviewed`, {
    headers: { origin: new URL(page.url()).origin },
    data: { reviewed, platform },
  });
  expect(res.ok()).toBe(true);
}

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("setup: import with both platforms, add build shots and issues", async ({ page }) => {
  slug = await importSample(page, `E2E controls ${Date.now()}`, ["ios", "android"]);
  await rememberName(page);
  for (const key of [SPLASH, WELCOME, PDP]) {
    await page.goto(stepUrl(key, "?platform=ios"));
    await onScreen(page, key);
    await expect(page.getByTestId("build-drop-zone")).toBeVisible();
    await pasteImage(page, 430, 932);
    await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  }
  await page.goto(stepUrl(SPLASH, "?platform=android"));
  await onScreen(page, SPLASH);
  await pasteImage(page, 430, 932, "#909090");
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await createIssue(page, slug, SPLASH, "Logo", "Logo is too low", "P1", "ios");
  await createIssue(page, slug, SPLASH, "Title", "Title colour is off", "P2", "android");
});

// ---------------------------------------------------------------- platform toggle (bug 1)

test("platform toggle: click and P switch shot, pins, counts and pills — also after moving between screens", async ({ page }) => {
  await open(page, WELCOME);
  // Move to another screen first: the URL now carries ?platform= (this is where the toggle used to do nothing).
  await page.keyboard.press("ArrowLeft");
  await onScreen(page, SPLASH);
  await expect(page).toHaveURL(/platform=ios/);
  await shown(page, "iOS");
  await expect(marker(page, 1)).toBeVisible();
  await expect(marker(page, 2)).toHaveCount(0);
  const iosShot = await page.getByRole("img", { name: "Build shot" }).getAttribute("src");

  await platformToggle(page).getByRole("radio", { name: "Android" }).click();
  await shown(page, "Android");
  await expect(page).toHaveURL(/platform=android/);
  await expect(page.getByRole("img", { name: "Build shot" })).not.toHaveAttribute("src", iosShot!);
  await expect(marker(page, 2)).toBeVisible();
  await expect(marker(page, 1)).toHaveCount(0);
  await expect(page.getByTestId("platform-counts")).toHaveText("iOS 1 · Android 1 open");
  await expect(pill(page, "Android")).toHaveAttribute("data-shown", "true");

  await page.keyboard.press("p");
  await shown(page, "iOS");
  await expect(page).toHaveURL(/platform=ios/);
  await expect(pill(page, "iOS")).toHaveAttribute("data-shown", "true");
  await page.keyboard.press("p");
  await shown(page, "Android");

  // A shared link opens the same view; back/forward follow ?platform=.
  await page.goto(stepUrl(SPLASH, "?platform=android"));
  await shown(page, "Android");
  await page.keyboard.press("ArrowRight");
  await onScreen(page, WELCOME);
  await shown(page, "Android");
  await page.goBack();
  await onScreen(page, SPLASH);
  await shown(page, "Android");
});

test("platform without a shot shows 'Add Android screenshot'", async ({ page }) => {
  await open(page, WELCOME, "?platform=android");
  await expect(page.getByTestId("build-drop-zone")).toContainText("Add Android screenshot");
  await page.keyboard.press("p");
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible();
  await expect(page.getByText("Add Android screenshot")).toHaveCount(0);
});

// ---------------------------------------------------------------- review flow (bug 3)

test("review pills: click toggles that platform, R the shown one; states are filled ✓ vs outlined ○", async ({ page }) => {
  await open(page, WELCOME);
  await expect(pill(page, "iOS")).toHaveAttribute("aria-pressed", "false");
  await expect(pill(page, "Android")).toHaveAttribute("aria-pressed", "false");
  await pill(page, "Android").click();
  await expect(pill(page, "Android")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => reviewedOnServer(page, WELCOME)).toEqual({ ios: false, android: true });
  await page.keyboard.press("r");
  await expect(pill(page, "iOS")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => reviewedOnServer(page, WELCOME)).toEqual({ ios: true, android: true });
  // Quick double toggle ends where the UI shows it.
  await pill(page, "iOS").click();
  await pill(page, "iOS").click();
  await pill(page, "iOS").click();
  await expect(pill(page, "iOS")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => reviewedOnServer(page, WELCOME)).toEqual({ ios: false, android: true });
  await pill(page, "Android").click();
  await expect.poll(() => reviewedOnServer(page, WELCOME)).toEqual({ ios: false, android: false });
  // Tooltip explains.
  await expectTooltip(page, pill(page, "iOS"), "Not reviewed on iOS yet — click to mark it", false);
});

test("Mark reviewed & next (both per screen): iOS → Android on the same screen, then the next screen on iOS", async ({ page }) => {
  await open(page, SPLASH);
  await expect(page.getByTestId("review-next-hint")).toHaveText("Next: Android on this screen");
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await expect(page.getByText("iOS ✓ — now check Android")).toBeVisible();
  await onScreen(page, SPLASH);
  await shown(page, "Android");
  await expect(page).toHaveURL(/platform=android/);
  await expect(page.getByTestId("review-next-hint")).toHaveText("Next: WELCOME (iOS)");
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await onScreen(page, WELCOME);
  await shown(page, "iOS");
  await expect.poll(() => reviewedOnServer(page, SPLASH)).toEqual({ ios: true, android: true });
});

test("Mark reviewed & next: no Android screenshot → next screen, and the toast says so", async ({ page }) => {
  await open(page, WELCOME);
  await expect(page.getByTestId("review-next-hint")).toHaveText("Next: PDP - DEFAULT (2)");
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await expect(page.getByText("iOS ✓ — no Android screenshot on this screen yet")).toBeVisible();
  await onScreen(page, PDP);
  await shown(page, "iOS");
});

test("⋯ Review order 'One platform at a time' stays on the platform; last screen offers the other platform", async ({ page }) => {
  await open(page, PDP, "?platform=android");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitemradio", { name: "One platform at a time" }).click();
  await expect(page.getByTestId("review-next-hint")).toHaveText("Next: CART");
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await onScreen(page, CART);
  await shown(page, "Android");
  // Last screen: mark it, then the footer says what to do next.
  await page.getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await expect(page.getByRole("button", { name: /screens? not reviewed on Android — go there/ })).toBeVisible();
  for (const key of [SPLASH, WELCOME]) await setReviewed(page, key, "android", true);
  await page.reload();
  await onScreen(page, CART);
  await expect(page.getByRole("button", { name: "Android done — start iOS" })).toBeVisible();
  await page.getByRole("button", { name: "Android done — start iOS" }).click();
  await shown(page, "iOS");
  await onScreen(page, PDP);
  // Back to the default order.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitemradio", { name: "Both platforms per screen" }).click();
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------- top bar

test("top bar: previous / next buttons and ← → move between screens", async ({ page }) => {
  await open(page, WELCOME);
  await page.getByRole("button", { name: "Next screen", exact: true }).first().click();
  await onScreen(page, PDP);
  await page.getByRole("button", { name: "Previous screen" }).click();
  await onScreen(page, WELCOME);
  await page.keyboard.press("ArrowRight");
  await onScreen(page, PDP);
  await page.keyboard.press("ArrowLeft");
  await onScreen(page, WELCOME);
});

test("top bar: Map (button and M) opens the map, Esc closes, a card jumps", async ({ page }) => {
  await open(page, WELCOME);
  await page.getByRole("button", { name: "Map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(map).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(map).toBeHidden();
  await page.keyboard.press("m");
  await expect(map).toBeVisible();
  await map.locator(`[data-testid="map-card"][data-screen-key="${CART}"]`).getByRole("button").first().click();
  await onScreen(page, CART);
});

test("top bar: Dashboard opens the dashboard; Share copies the link with the platform", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await open(page, WELCOME, "?platform=android");
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/s/${WELCOME}?platform=android`);
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${slug}/dashboard`));
});

test("⋯ menu: Open in Figma points at the frame; Go to the first screen", async ({ page }) => {
  await open(page, PDP);
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: "Open in Figma" })).toHaveAttribute("href", /figma\.com\/design\/SAMPLEfile0001\/\?node-id=101-4/);
  await page.getByRole("menuitem", { name: "Go to the first screen" }).click();
  await onScreen(page, SPLASH);
});

// ---------------------------------------------------------------- help and tips

test("help: toolbar ?, the ? key and ⋯ → Help open 'Tools & shortcuts' with every section", async ({ page }) => {
  await open(page, WELCOME);
  const help = page.getByRole("dialog", { name: "Tools & shortcuts" });
  await tool(page, "Tools & shortcuts").click();
  await expect(help).toBeVisible();
  for (const section of ["Tools", "View & compare", "Review", "Issues", "Map & navigation"]) {
    await expect(help.getByRole("region", { name: section })).toBeVisible();
  }
  await expect(help.getByRole("region", { name: "View & compare" })).toContainText("Align");
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await page.keyboard.press("?");
  await expect(help).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /Help/ }).click();
  await expect(help).toBeVisible();
});

test("tips: shown on the first visit, 5 steps from the journey, Skip remembered; ⋯ Show tips again", async ({ page }) => {
  await rememberName(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("tour-cleared")) {
      localStorage.removeItem("snag:tour");
      sessionStorage.setItem("tour-cleared", "1");
    }
  });
  await page.goto(stepUrl(WELCOME, "?platform=ios"));
  const tour = page.getByTestId("tour");
  await expect(tour).toContainText("Tip 1 of 5");
  await expect(tour).toContainText("Where the project is");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour).toContainText("Your tools are down here");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour).toContainText("iOS or Android");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour).toContainText("Inspector and Specs");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour).toContainText("Mark reviewed & next");
  await expect(tour.getByRole("button", { name: "Open the guide" })).toBeVisible();
  await tour.getByRole("button", { name: "Done" }).click();
  await expect(tour).toBeHidden();
  await page.reload();
  await onScreen(page, WELCOME);
  await page.waitForTimeout(1200);
  await expect(tour).toBeHidden();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Show tips again" }).click();
  await expect(tour).toContainText("Tip 1 of 5");
  await tour.getByRole("button", { name: "Skip tips" }).click();
  await expect(tour).toBeHidden();
});

// ---------------------------------------------------------------- toolbar

test("toolbar: groups are labelled and every button's tooltip says name · key", async ({ page }) => {
  await open(page, WELCOME);
  for (const g of ["Tools", "Show", "Zoom", "Compare", "Panels"]) await expect(toolbar(page).getByRole("group", { name: g })).toBeVisible();
  const tips: [string, string][] = [
    ["Comment", "Comment · C"],
    ["Hand", "Hand · H"],
    ["Colour picker", "Colour picker · I"],
    ["Zoom out", "Zoom out · −"],
    ["Zoom in", "Zoom in · +"],
    ["Sync scroll", "Sync scroll"],
    ["Align", "Align the screenshot to the design · A"],
    ["Specs outlines", "Specs outlines · S"],
    ["Feature outlines", "Feature outlines · F"],
    ["Specs legend", "Specs legend"],
    ["Side panel", "Side panel"],
    ["Tools & shortcuts", "Tools & shortcuts · ?"],
  ];
  for (const [name, text] of tips) {
    await expectTooltip(page, tool(page, name), text);
  }
});

test("toolbar Tools: Comment (C), Hand (H), Picker (I) and the mode chip in plain words", async ({ page }) => {
  await open(page, WELCOME);
  await expect(tool(page, "Comment")).toHaveAttribute("aria-pressed", "true");
  await expect(modeChip(page)).toHaveText("Comment—click or drag on an image to add an issue");
  await tool(page, "Hand").click();
  await expect(tool(page, "Hand")).toHaveAttribute("aria-pressed", "true");
  await expect(modeChip(page)).toContainText("Hand");
  await page.keyboard.press("c");
  await expect(tool(page, "Comment")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("h");
  await expect(tool(page, "Hand")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("i");
  await expect(tool(page, "Colour picker")).toHaveAttribute("aria-pressed", "true");
  await expect(modeChip(page)).toContainText("Picker—click to copy a colour");
  await page.keyboard.press("Escape");
  await expect(tool(page, "Comment")).toHaveAttribute("aria-pressed", "true");
  await tool(page, "Colour picker").click();
  await expect(tool(page, "Colour picker")).toHaveAttribute("aria-pressed", "true");
  await tool(page, "Colour picker").click();
  await expect(tool(page, "Comment")).toHaveAttribute("aria-pressed", "true");
});

test("toolbar Show: All / Open / Mine filter the pins", async ({ page, playwright, baseURL }) => {
  // Issue #3 by someone else (not mine); #1 was added in my name.
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: "snag_name=Someone%20else", origin: ORIGIN } });
  const res = await other.post(`/api/p/${slug}/issues`, {
    data: { screenKey: SPLASH, target: "design", shape: "pin", x: 0.3, y: 0.3, elementName: "Badge", body: "Badge is missing", severity: "P3", platform: "ios" },
  });
  expect(res.status()).toBe(201);
  const n = ((await res.json()) as { issue: { number: number } }).issue.number;
  await other.dispose();

  await open(page, SPLASH);
  const show = page.getByRole("radiogroup", { name: "Pins on canvas" });
  await show.getByRole("radio", { name: "All" }).click();
  await expect(marker(page, 1)).toBeVisible();
  await expect(marker(page, n)).toBeVisible();
  await show.getByRole("radio", { name: "Mine" }).click();
  await expect(show.getByRole("radio", { name: "Mine" })).toHaveAttribute("aria-checked", "true");
  await expect(marker(page, 1)).toBeVisible();
  await expect(marker(page, n)).toHaveCount(0);
  // Open only: a resolved pin disappears.
  await show.getByRole("radio", { name: "All" }).click();
  await marker(page, n).click();
  await page.getByRole("dialog", { name: `Issue #${n}` }).getByRole("button", { name: "Resolve on iOS" }).click();
  await page.keyboard.press("Escape");
  await expect(marker(page, n)).toBeVisible();
  await show.getByRole("radio", { name: "Open" }).click();
  await expect(marker(page, n)).toHaveCount(0);
  await expect(marker(page, 1)).toBeVisible();
  await show.getByRole("radio", { name: "All" }).click();
});

test("toolbar Zoom: Fit screen by default, − / + / menu, keys + − 0, Fit width", async ({ page }) => {
  const canvas = page.getByTestId("screen-canvas");
  const zoomOf = async () => Number(await canvas.getAttribute("data-zoom"));
  const zoomBtn = toolbar(page).getByRole("button", { name: /^Zoom: / });
  // A 430 × 932 screen: Fit screen = one screen-height fits the pane (no tiny phone in grey).
  await open(page, SPLASH);
  await expect(zoomBtn).toContainText("Fit");
  await expect.poll(zoomOf).toBeLessThan(1); // measured once the pane has its size
  const short = await zoomOf();
  const pane = await page.locator('[data-pane="design"]').boundingBox();
  expect(932 * short).toBeLessThanOrEqual(pane!.height);
  expect(932 * short).toBeGreaterThan(pane!.height * 0.6);

  // B18: on a long screen (2000 px > 1.5 × 932) Fit fits the width (up to 100 %) and the design scrolls.
  await open(page, PDP);
  await expect(zoomBtn).toContainText("Fit");
  const designPane = page.locator('[data-pane="design"]');
  await expect
    .poll(async () => (await zoomOf()) - Math.min(1, ((await designPane.evaluate((el) => el.clientWidth)) - 64) / 430))
    .toBeCloseTo(0, 2);
  const fit = await zoomOf();
  await tool(page, "Zoom in").click();
  await expect.poll(zoomOf).toBeGreaterThan(fit);
  await page.keyboard.press("0");
  await expect.poll(zoomOf).toBeCloseTo(fit, 2);
  await tool(page, "Zoom out").click();
  await expect.poll(zoomOf).toBeLessThan(fit);
  await page.keyboard.press("+");
  await page.keyboard.press("0");
  await page.keyboard.press("-");
  await expect.poll(zoomOf).toBeLessThan(fit);
  await zoomBtn.click();
  await page.getByRole("menuitemradio", { name: "100 %" }).click();
  await expect.poll(zoomOf).toBe(1);
  await zoomBtn.click();
  await page.getByRole("menuitemradio", { name: "Fit width" }).click();
  await expect(zoomBtn).toContainText("Fit width");
  const w = await zoomOf();
  const paneW = (await page.locator('[data-pane="design"]').boundingBox())!.width;
  expect(430 * w).toBeGreaterThan(paneW - 64 - 20);
  await zoomBtn.click();
  await page.getByRole("menuitemradio", { name: "Fit screen · 0" }).click();
  await expect(zoomBtn).toContainText("Fit");
});

test("toolbar Compare: Side by side is the default; Overlay (control and O) is remembered; opacity and Difference", async ({ page }) => {
  await open(page, PDP);
  await expect(compare(page, "Side by side")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("region", { name: "Build" })).toBeVisible();
  await compare(page, "Overlay").click();
  await expect(page.getByRole("region", { name: "Overlay" })).toBeVisible();
  await page.reload();
  await onScreen(page, PDP);
  await expect(compare(page, "Overlay")).toHaveAttribute("aria-checked", "true");
  const slider = page.getByLabel("Build shot opacity");
  await slider.fill("80");
  await expect(page.getByRole("img", { name: "Build shot" })).toHaveCSS("opacity", "0.8");
  await toolbar(page).getByRole("button", { name: "Difference" }).click();
  await expect(page.getByRole("img", { name: "Build shot" })).toHaveCSS("mix-blend-mode", "difference");
  await toolbar(page).getByRole("button", { name: "Difference" }).click();
  await page.keyboard.press("o");
  await expect(compare(page, "Side by side")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("o");
  await expect(compare(page, "Overlay")).toHaveAttribute("aria-checked", "true");
  await compare(page, "Side by side").click();
  await expect(page.getByRole("region", { name: "Build" })).toBeVisible();
});

test("toolbar Sync scroll: on, the build follows the design; off, it stays", async ({ page }) => {
  await open(page, PDP);
  const design = page.locator('[data-pane="design"]');
  const build = page.locator('[data-pane="build"]');
  await tool(page, "Zoom in").click();
  await tool(page, "Zoom in").click();
  await expect(tool(page, "Sync scroll")).toHaveAttribute("aria-pressed", "true");
  await design.evaluate((el) => el.scrollTo({ top: 300, behavior: "instant" }));
  await expect.poll(() => build.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await tool(page, "Sync scroll").click();
  await expect(tool(page, "Sync scroll")).toHaveAttribute("aria-pressed", "false");
  await build.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  await design.evaluate((el) => el.scrollTo({ top: 50, behavior: "instant" }));
  await page.waitForTimeout(300);
  expect(await build.evaluate((el) => el.scrollTop)).toBe(0);
  await tool(page, "Sync scroll").click();
  await page.keyboard.press("0");
});

test("Align (bug 2): A switches to Overlay and opens the panel; buttons, fields, keys; saved per platform", async ({ page }) => {
  await open(page, SPLASH);
  await expect(compare(page, "Side by side")).toHaveAttribute("aria-checked", "true");
  // Outside Align, arrows change the screen.
  await page.keyboard.press("a");
  await expect(compare(page, "Overlay")).toHaveAttribute("aria-checked", "true");
  const panel = alignPanel(page);
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("align-hint")).toHaveText("Arrow keys move it · Shift = 10 px · + / − scale · Enter or Esc = Done");
  await expect(modeChip(page)).toContainText("Align—arrows move the screenshot");
  await expect(tool(page, "Align")).toHaveAttribute("aria-pressed", "true");

  const saved = () => page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/build-shots/") && r.ok());
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dx", "1");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "10");
  await expect(panel.getByRole("textbox", { name: "X", exact: true })).toHaveValue("1");
  await expect(panel.getByRole("textbox", { name: "Y", exact: true })).toHaveValue("10");
  await expect(page).toHaveURL(new RegExp(`/s/${SPLASH}`)); // arrows moved the shot, not the screen

  await panel.getByRole("button", { name: "Move left" }).click();
  await panel.getByRole("button", { name: "Move up" }).click();
  await panel.getByRole("button", { name: "Move right" }).click();
  await panel.getByRole("button", { name: "Move down" }).click();
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dx", "1");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "10");
  await panel.getByRole("button", { name: "Scale up" }).click();
  await expect(panel.getByRole("textbox", { name: "Scale", exact: true })).toHaveValue("101");
  await panel.getByRole("button", { name: "Scale down" }).click();
  await expect(panel.getByRole("textbox", { name: "Scale", exact: true })).toHaveValue("100");
  await page.keyboard.press("+");
  await expect(panel.getByRole("textbox", { name: "Scale", exact: true })).toHaveValue("101");
  await page.keyboard.press("-");

  await panel.getByRole("textbox", { name: "X", exact: true }).fill("-12");
  await panel.getByRole("textbox", { name: "X", exact: true }).press("Enter");
  await panel.getByRole("textbox", { name: "Scale", exact: true }).fill("110");
  await panel.getByRole("textbox", { name: "Scale", exact: true }).press("Enter");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dx", "-12");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-scale", "1.1");
  await panel.getByRole("button", { name: "Fit to design width" }).click();
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dx", "0");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-scale", "1");
  const done = saved();
  await panel.getByRole("button", { name: "Skip status bar" }).click();
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "-54"); // iOS bar, the sample design has none
  await done;
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();
  await expect(tool(page, "Align")).toHaveAttribute("aria-pressed", "false");
  // Align off: arrows change the screen again, + zooms.
  await page.keyboard.press("ArrowRight");
  await onScreen(page, WELCOME);
  await page.keyboard.press("ArrowLeft");
  await onScreen(page, SPLASH);

  // Saved for this shot: after a reload, iOS keeps it, Android has its own.
  await page.reload();
  await onScreen(page, SPLASH);
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "-54");
  await page.keyboard.press("p");
  await shown(page, "Android");
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "0");
  await tool(page, "Align").click();
  await expect(alignPanel(page)).toContainText("Align Android screenshot");
  await alignPanel(page).getByRole("button", { name: "Skip status bar" }).click();
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "-32");
  const reset = saved();
  await alignPanel(page).getByRole("button", { name: "Reset" }).click();
  await reset;
  await expect(buildStage(page)).toHaveAttribute("data-overlay-dy", "0");
  await alignPanel(page).getByRole("button", { name: "Done" }).click();
  await expect(alignPanel(page)).toBeHidden();
  await page.keyboard.press("p");
  await tool(page, "Align").click();
  await alignPanel(page).getByRole("button", { name: "Reset" }).click();
  await alignPanel(page).getByRole("button", { name: "Close Align" }).click();
  await expect(alignPanel(page)).toBeHidden();
  await compare(page, "Side by side").click();
});

test("Align: pins on the build shot follow the transform", async ({ page }) => {
  await open(page, PDP);
  await page.keyboard.press("a");
  const panel = alignPanel(page);
  await panel.getByRole("button", { name: "Done" }).click();
  // A build pin, then move the shot: the pin moves with it.
  await page.keyboard.press("o");
  await page.keyboard.press("o");
  const box = (await buildStage(page).boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + 100);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await nameElement(draft, "Hero");
  await draft.getByLabel("Describe the issue").fill("Hero image is cropped");
  await draft.getByRole("button", { name: /^Save/ }).click();
  await expect(draft).toBeHidden();
  const pin = page.getByTestId("screen-canvas").getByRole("button", { name: /^Issue #\d+: Hero/ }).last();
  // The saved pin replaces the optimistic one: read until a box is there.
  let before = { x: 0, y: 0, width: 0, height: 0 };
  await expect(async () => {
    const b = await pin.boundingBox();
    expect(b).not.toBeNull();
    before = b!;
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press("a");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  // The pin re-renders while Align opens: read its box again until it has moved.
  await expect.poll(async () => (await pin.boundingBox())?.x ?? -1).toBeGreaterThan(before.x + 10);
  await alignPanel(page).getByRole("button", { name: "Reset" }).click();
  await alignPanel(page).getByRole("button", { name: "Done" }).click();
  await compare(page, "Side by side").click();
});

test("toolbar Panels: Specs outlines (S), Specs legend and Side panel", async ({ page }) => {
  await open(page, PDP);
  await tool(page, "Specs outlines").click();
  await expect(tool(page, "Specs outlines")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-spec-box="text"]').first()).toBeVisible();
  await page.keyboard.press("s");
  await expect(tool(page, "Specs outlines")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("complementary", { name: "Specs legend" })).toBeVisible();
  await tool(page, "Specs legend").click();
  await expect(page.getByRole("complementary", { name: "Specs legend" })).toHaveCount(0);
  await tool(page, "Specs legend").click();
  await expect(page.getByRole("complementary", { name: "Specs legend" })).toBeVisible();
  await tool(page, "Side panel").click();
  await expect(page.getByRole("complementary", { name: "Side panel" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show side panel" }).click();
  await expect(page.getByRole("complementary", { name: "Side panel" })).toBeVisible();
});

test("toolbar Panels: Feature outlines (F) and the feature chips above the design", async ({ page }) => {
  await open(page, PDP);
  await expect(page.locator('[data-testid="feature-chip"][data-feature="sticky-cta-add-to-basket"]')).toBeVisible();
  await tool(page, "Feature outlines").click();
  await expect(tool(page, "Feature outlines")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-feature-box="Sticky CTA (Add to basket)"]')).toBeVisible();
  await page.keyboard.press("f");
  await expect(tool(page, "Feature outlines")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("feature-layer")).toHaveCount(0);
});

test("side panel: Issues / Specs tabs, a row opens its pin, hide and show", async ({ page }) => {
  await open(page, SPLASH);
  const panel = page.getByRole("complementary", { name: "Side panel" });
  await panel.getByRole("tab", { name: "Specs" }).click();
  await expect(panel.getByRole("region", { name: "Fonts" })).toBeVisible();
  await panel.getByRole("tab", { name: /Issues/ }).click();
  await panel.getByRole("list", { name: "Issues on this screen" }).getByRole("button", { name: /^Issue #1:/ }).click();
  await expect(page.getByRole("dialog", { name: "Issue #1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Hide side panel" }).click();
  await page.getByRole("button", { name: "Show side panel" }).click();
  await expect(panel).toBeVisible();
  expect(NAME).toBeTruthy();
});
