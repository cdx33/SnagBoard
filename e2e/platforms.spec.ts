import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, NAME, onScreen, passcode, pasteImage, rememberName, review, SAMPLE_KEYS, gotoDashboard } from "./helpers";

/** B09 (SPEC §5, §6.1, §6.2, §8, §9.1): iOS + Android in one project, and Send to… → Copy. */

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const KEY = SAMPLE_KEYS[0];
let slug = "";
const stepUrl = (key: string, q = "") => `/p/${slug}/s/${key}${q}`;
const dashboardUrl = () => `/p/${slug}/dashboard`;

const toggle = (page: Page) => page.getByRole("radiogroup", { name: "Platform" }).first();
const shown = (page: Page, label: "iOS" | "Android") => expect(toggle(page).getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
const marker = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^Issue #${n}:`) }).first();
const thread = (page: Page, n: number) => page.getByRole("dialog", { name: `Issue #${n}` });

async function apiIssue(page: Page, n: number) {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { issue: { status: string; platforms: { platform: string; status: string }[] } }).issue;
}

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("import the sample with both platforms", async ({ page }) => {
  slug = await importSample(page, `E2E platforms ${Date.now()}`, ["ios", "android"]);
});

test("toggle: click, P, remembered after reload, ?platform= wins; build shots per platform", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  await onScreen(page, KEY);
  await shown(page, "iOS");

  // A build shot pasted on iOS stays on iOS; Android still asks for its own.
  await pasteImage(page, 430, 932);
  await expect(page.getByText("Build shot added")).toBeVisible({ timeout: 30_000 });
  await toggle(page).getByRole("radio", { name: "Android" }).click();
  await shown(page, "Android");
  await expect(page).toHaveURL(/platform=android/, { timeout: 20_000 });
  await expect(page.getByText("Add Android screenshot")).toBeVisible();

  await page.keyboard.press("p");
  await shown(page, "iOS");
  await expect(page.getByText("Add Android screenshot")).toHaveCount(0);
  await page.keyboard.press("p");
  await shown(page, "Android");

  // Remembered per project (without the query too).
  await page.goto(stepUrl(KEY));
  await onScreen(page, KEY);
  await shown(page, "Android");
  // The URL wins over the remembered choice.
  await page.goto(stepUrl(KEY, "?platform=ios"));
  await onScreen(page, KEY);
  await shown(page, "iOS");
});

test("R marks only the shown platform; the first pass needs every screen on both", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(SAMPLE_KEYS[1], "?platform=ios"));
  await onScreen(page, SAMPLE_KEYS[1]);
  const ios = page.getByRole("button", { name: "Reviewed on iOS" });
  await expect(ios).toHaveAttribute("aria-pressed", "false");
  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${SAMPLE_KEYS[1]}/reviewed`) && r.ok());
  await page.keyboard.press("r");
  await saved;
  await expect(ios).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("review-pill-android")).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Reviewed on Android" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("review-pill-ios")).toHaveAttribute("aria-pressed", "true");

  // Every screen on iOS is not enough.
  for (const key of SAMPLE_KEYS) await review(page, slug, key, "ios");
  await page.goto(dashboardUrl());
  await expect(page.getByTestId("first-pass-title")).toHaveText("First pass: iOS 4 / 4 · Android 0 / 4 screens reviewed");
  await expect(page.getByText("Unlocks after the first pass", { exact: true })).toBeVisible();

  for (const key of SAMPLE_KEYS.slice(0, 3)) await review(page, slug, key, "android");
  await page.goto(stepUrl(SAMPLE_KEYS[3], "?platform=android"));
  await onScreen(page, SAMPLE_KEYS[3]);
  await page.getByRole("button", { name: "Reviewed on Android" }).click();
  const dialog = page.getByRole("dialog", { name: /First pass complete/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Open the dashboard" }).click();
  await expect(page.getByRole("region", { name: "Outputs" })).toBeVisible();
});

test("status per platform: Also on Android → Resolve on Android → still open on iOS, dashboard split", async ({ page }) => {
  await rememberName(page);
  await createIssue(page, slug, KEY, "Logo", "Logo is 20 px too low", "P1", "ios");
  await page.goto(stepUrl(KEY, "?platform=ios"));
  await onScreen(page, KEY);
  await marker(page, 1).click();
  const t = thread(page, 1);
  await expect(t.getByTestId("platform-chips").locator("li")).toHaveCount(1);
  await t.getByRole("button", { name: "Also on Android" }).click();
  await expect(t.getByTestId("platform-chips").locator("li")).toHaveCount(2);
  await expect.poll(async () => (await apiIssue(page, 1)).platforms.map((p) => p.platform), { timeout: 20_000 }).toEqual(["ios", "android"]);

  // Switch to Android: the issue is shown there too (design pin), act on Android only.
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await shown(page, "Android");
  await marker(page, 1).click();
  await thread(page, 1).getByRole("button", { name: "Resolve on Android" }).click();
  await expect(thread(page, 1).getByText(`Resolved on Android by ${NAME}`)).toBeVisible({ timeout: 15_000 });
  await expect(thread(page, 1).locator('li[data-platform="ios"]')).toContainText("Open");
  await expect(thread(page, 1).locator('li[data-platform="android"]')).toContainText("Resolved");
  await expect.poll(async () => apiIssue(page, 1), { timeout: 20_000 }).toMatchObject({
    status: "open",
    platforms: [
      { platform: "ios", status: "open" },
      { platform: "android", status: "resolved" },
    ],
  });
  await expect(page.getByTestId("platform-counts")).toHaveText("iOS 1 · Android 0 open");

  await page.goto(dashboardUrl());
  await expect(page.getByTestId("tile-open")).toHaveAttribute("aria-label", "Open: 1");
  await expect(page.getByTestId("tile-open-ios")).toHaveAttribute("aria-label", "Open on iOS: 1");
  await expect(page.getByTestId("tile-open-android")).toHaveAttribute("aria-label", "Open on Android: 0");
  await expect(page.getByTestId("tile-resolved-android")).toHaveAttribute("aria-label", "Resolved on Android: 1");

  // The platform filter narrows the list to issues open on that platform.
  // Re-pick until it sticks: a change made before hydration is lost (React resets the select).
  await expect(async () => {
    await page.getByLabel("Platform").selectOption("android");
    await expect(page).toHaveURL(/platform=android/, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText("No issues match these filters.")).toBeVisible();
});

test("Send to… → Copy: template + data; only-new skips what was already sent", async ({ page, context }) => {
  await rememberName(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createIssue(page, slug, SAMPLE_KEYS[1], "Title", "Title is the wrong weight", "P2", "android");
  await gotoDashboard(page, dashboardUrl());

  await page.getByTestId("send-filters").click();
  const dialog = page.getByRole("dialog", { name: "Send to…" });
  await dialog.getByRole("radio", { name: "Create Jira tickets" }).check();
  await expect(dialog.getByRole("checkbox", { name: "Only new or changed since last send" })).toBeChecked();
  await expect(dialog.getByTestId("send-scope")).toContainText("2 issues to send");
  await expect(dialog.getByTestId("send-preview")).toContainText("Create Jira tickets");
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByText(/Copied 2 issues for Create Jira tickets/)).toBeVisible();

  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("# Create Jira tickets");
  expect(text).toContain("<!-- snag-report@10 -->");
  expect(text).toContain("SNAG-1");
  expect(text).toContain("SNAG-2");
  await expect.poll(async () => (await page.request.get(`/api/p/${slug}/issues/1`).then((r) => r.json())).issue.lastSentTo).toBe("create-jira");

  // Second time: nothing new for create-jira; a summary template still sends everything.
  await page.keyboard.press("Escape");
  await gotoDashboard(page, dashboardUrl());
  await page.getByTestId("send-filters").click();
  const again = page.getByRole("dialog", { name: "Send to…" });
  await again.getByRole("radio", { name: "Create Jira tickets" }).check();
  await expect(again.getByText(/Nothing new/)).toBeVisible();
  await expect(again.getByRole("button", { name: "Copy", exact: true })).toBeDisabled();
  await again.getByRole("radio", { name: "Stand-up summary" }).check();
  await expect(again.getByRole("checkbox", { name: "Only new or changed since last send" })).toHaveCount(0);
  await expect(again.getByTestId("send-scope")).toContainText("2 issues to send");

  // One issue from the step: the selection is just that issue.
  await page.goto(stepUrl(SAMPLE_KEYS[1], "?platform=android"));
  await onScreen(page, SAMPLE_KEYS[1]);
  await marker(page, 2).click();
  await thread(page, 2).getByRole("button", { name: "Send to…" }).click();
  const one = page.getByRole("dialog", { name: "Send to…" });
  await expect(one.getByTestId("send-scope")).toContainText("Issue #2");
  await one.getByRole("radio", { name: "Stand-up summary" }).check();
  await expect(one.getByTestId("send-scope")).toContainText("1 issue to send");
});
