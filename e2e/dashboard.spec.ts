import { expect, test, type Page } from "@playwright/test";
import { cleanup, importSample, passcode, SAMPLE_KEYS, unlock } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const NAME = "E2E Reviewer";
const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const [SPLASH, WELCOME, , CART] = SAMPLE_KEYS; // 101-1, 101-2, 101-4 (PDP), 101-5

let slug = "";
const stepUrl = (key: string) => `/p/${slug}/s/${key}`;
const dashboardUrl = () => `/p/${slug}/dashboard`;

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

async function review(page: Page, screenKey: string) {
  const res = await page.request.post(`/api/p/${slug}/s/${screenKey}/reviewed`, { headers: { origin: ORIGIN }, data: { reviewed: true } });
  expect(res.ok()).toBe(true);
}

const mapDialog = (page: Page) => page.getByRole("dialog", { name: "Map" });
const cards = (page: Page) => page.getByTestId("map-card");
const tile = (page: Page, id: string) => page.getByTestId(`tile-${id}`);
const filterForm = (page: Page) => page.getByRole("search", { name: "Filter issues" });
const issueList = (page: Page) => page.getByRole("list", { name: "Issues", exact: true });

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E dashboard ${Date.now()}`);
});

test("map: search, Enter jumps, size is remembered", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(SPLASH));
  // The `M` shortcut works once the page has hydrated: keep pressing until the map is open (it only opens).
  await expect(async () => {
    await page.keyboard.press("m");
    await expect(mapDialog(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByLabel("Search screens")).toBeFocused();
  await expect(cards(page)).toHaveCount(4);
  // Categories are columns with their name and screen count.
  await expect(mapDialog(page).getByRole("region", { name: "onboarding" })).toContainText("2 screens");
  // The screen you are on is highlighted.
  await expect(cards(page).first().locator("button[aria-current='page']")).toBeVisible();

  await page.getByLabel("Search screens").fill("cart");
  await expect(cards(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/s/${CART}`));
  await expect(mapDialog(page)).toBeHidden();

  await page.getByRole("button", { name: "Map" }).click();
  await page.getByRole("radio", { name: "L", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(mapDialog(page)).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Map" }).click();
  await expect(page.getByRole("radio", { name: "L", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("map: filter 'With open issues' and open an issue from its line", async ({ page }) => {
  await rememberName(page);
  await createIssue(page, WELCOME, "Header", "Wrong colour", "P1");
  await createIssue(page, WELCOME, "Button", "Label is not centred", "P2");
  await createIssue(page, CART, "Checkout", "Too small", "P3");

  await page.goto(stepUrl(SPLASH));
  await page.getByRole("button", { name: "Map" }).click();
  await expect(cards(page)).toHaveCount(4);
  await page.getByRole("radio", { name: "With open issues" }).click();
  await expect(cards(page)).toHaveCount(2);
  const welcome = page.locator(`[data-testid="map-card"][data-screen-key="${WELCOME}"]`);
  await expect(welcome).toContainText("#1 Header");
  await expect(welcome).toContainText("#2 Button");
  await expect(welcome.getByLabel("2 open issues, worst P1")).toBeVisible();

  await page.getByRole("radio", { name: "With build shot" }).click();
  await expect(cards(page)).toHaveCount(0); // no build shots yet
  await page.getByRole("radio", { name: "Missing build shot" }).click();
  await expect(cards(page)).toHaveCount(4);
  await page.getByRole("radio", { name: "With open issues" }).click();
  await expect(cards(page)).toHaveCount(2);

  // An issue line opens that issue on its screen (another screen: it navigates first).
  await page.locator(`[data-testid="map-card"][data-screen-key="${CART}"]`).getByRole("button", { name: /#3 Checkout/ }).click();
  await expect(mapDialog(page)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/s/${CART}\\?issue=3`));
  await expect(page.getByRole("dialog", { name: "Issue #3" })).toBeVisible();
});

test("first pass: dashboard is locked, the last review opens the dialog, then it unlocks", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  await expect(page.getByText("First pass: 0 / 4 screens reviewed")).toBeVisible();
  await expect(page.getByText("Unlocks after the first pass", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue reviewing" })).toBeVisible();
  // Non-team users have no "Finish first pass now".
  await expect(page.getByRole("button", { name: "Finish first pass now" })).toHaveCount(0);

  for (const key of SAMPLE_KEYS.slice(0, 3)) await review(page, key);
  await page.goto(stepUrl(SAMPLE_KEYS[3]));
  await page.getByRole("button", { name: "Reviewed", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /First pass complete/ });
  await expect(dialog).toContainText("3 issues found");
  await dialog.getByRole("button", { name: "Open the dashboard" }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboardUrl()}$`));

  await expect(page.getByText("Unlocks after the first pass", { exact: true })).toHaveCount(0);
  await expect(tile(page, "open")).toContainText("3");
  await expect(tile(page, "new")).toContainText("3");
  await expect(tile(page, "persisting")).toContainText("0");
  await expect(page.getByRole("table")).toContainText("onboarding");
  await expect(issueList(page).getByRole("link")).toHaveCount(3);
  // Opening the project now lands on the dashboard (no remembered screen in a fresh context).
});

test("a tile filters the issue list and the filters live in the URL", async ({ page }) => {
  await page.goto(dashboardUrl());
  await tile(page, "open").click();
  await expect(issueList(page).getByRole("link")).toHaveCount(3);
  await filterForm(page).getByLabel("Severity").selectOption("P1");
  await expect(page).toHaveURL(/severity=P1/);
  await expect(issueList(page).getByRole("link")).toHaveCount(1);
  await expect(issueList(page)).toContainText("#1");
  // A copied link shows the same list.
  await page.goto(page.url());
  await expect(filterForm(page).getByLabel("Severity")).toHaveValue("P1");
  await expect(issueList(page).getByRole("link")).toHaveCount(1);
  await page.getByLabel("Search issues").fill("centred");
  await expect(page).toHaveURL(/q=centred/);
  await expect(page.getByText("No issues match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(issueList(page).getByRole("link")).toHaveCount(3);
});

test("round 2: re-check one issue as Still there and one as Fixed, tiles update", async ({ page }) => {
  await unlock(page);
  await page.goto(dashboardUrl());
  await expect(page.getByTestId("round-title")).toHaveText("Round 1 · first build");
  await page.getByRole("button", { name: "Start new round" }).click();
  const confirm = page.getByRole("dialog", { name: "Start round 2?" });
  await expect(confirm).toContainText("Upload new build shots");
  await confirm.getByRole("button", { name: "Start round 2" }).click();
  await expect(page.getByTestId("round-title")).toHaveText("Round 2 · re-checked 0 / 3 open issues");
  await expect(tile(page, "not-rechecked")).toContainText("3");
  await expect(tile(page, "new")).toContainText("0");

  await page.getByRole("link", { name: "Start re-check" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}\\?recheck=1`));
  await expect(page.getByTestId("recheck-progress")).toHaveText("Re-check: 0 / 3");
  await expect(page.getByTestId("recheck-item")).toHaveCount(2);

  await page.getByRole("button", { name: "Still there: #1" }).click();
  await expect(page.getByTestId("recheck-progress")).toHaveText("Re-check: 1 / 3");
  await expect(page.getByRole("button", { name: "Still there: #1" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Fixed: #2" }).click();
  await expect(page.getByTestId("recheck-progress")).toHaveText("Re-check: 2 / 3");
  await expect(page.getByTestId("recheck-item")).toHaveCount(1);

  // Navigation is limited to screens still waiting: next goes to the cart, and the URL keeps the mode.
  await page.getByRole("button", { name: "Next screen to re-check" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${CART}\\?recheck=1`));
  await page.getByRole("button", { name: "Still there: #3" }).click();

  // All done → back on the dashboard with updated numbers.
  await expect(page).toHaveURL(new RegExp(`${dashboardUrl()}$`));
  await expect(page.getByTestId("round-title")).toHaveText("Round 2 · re-checked 3 / 3 open issues");
  await expect(tile(page, "open")).toContainText("2");
  await expect(tile(page, "persisting")).toContainText("2");
  await expect(tile(page, "not-rechecked")).toContainText("0");
  await expect(tile(page, "resolved")).toContainText("1");
  await expect(tile(page, "resolved")).toContainText("1 this round");

  await tile(page, "persisting").click();
  await expect(issueList(page).getByRole("link")).toHaveCount(2);
});

test("exit re-check goes back to the dashboard", async ({ page }) => {
  await unlock(page);
  // Start another round so there is something to re-check again.
  await page.goto(dashboardUrl());
  await page.getByRole("button", { name: "Start new round" }).click();
  await page.getByRole("dialog", { name: "Start round 3?" }).getByRole("button", { name: "Start round 3" }).click();
  await expect(page.getByTestId("round-title")).toHaveText("Round 3 · re-checked 0 / 2 open issues");
  await page.getByRole("link", { name: "Start re-check" }).click();
  await expect(page.getByTestId("recheck-progress")).toHaveText("Re-check: 0 / 2");
  await page.getByRole("button", { name: "Exit re-check" }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboardUrl()}$`));
});
