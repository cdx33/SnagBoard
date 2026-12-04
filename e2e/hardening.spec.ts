import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, onScreen, ORIGIN, passcode, rememberName, SAMPLE_KEYS, unlock } from "./helpers";

/**
 * B08 hardening: permissions, body limits, delete screen + undo, archived = read-only, and keyboard/focus
 * behaviour of the step view. Never sends a wrong passcode (that would count towards this IP's lockout).
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const [SPLASH, WELCOME, PDP] = SAMPLE_KEYS;
const PROJECT = `E2E hardening ${Date.now()}`;

let slug = "";
const stepUrl = (key: string) => `/p/${slug}/s/${key}`;
const thread = (page: Page, n: number) => page.getByRole("dialog", { name: `Issue #${n}` });
const listRow = (page: Page, n: number) =>
  page.getByRole("list", { name: "Issues on this screen" }).getByRole("button", { name: new RegExp(`^Issue #${n}:`) });

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("import the sample and add issues", async ({ page }) => {
  slug = await importSample(page, PROJECT);
  await rememberName(page);
  await createIssue(page, slug, SPLASH, "Logo", "Logo is too small", "P2");
  await createIssue(page, slug, WELCOME, "Header", "Header should be indigo", "P1");
});

test("team-only routes refuse a link holder; a script without passcode or Origin is refused", async ({ request }) => {
  const linkHolder = { headers: { origin: ORIGIN }, data: {} };
  const teamOnly = [
    request.post(`/api/p/${slug}/s/${SPLASH}/accept-suggestions`, linkHolder),
    request.post(`/api/p/${slug}/s/${SPLASH}/reject-suggestions`, linkHolder),
    request.delete(`/api/p/${slug}/s/${SPLASH}`, linkHolder),
    request.post(`/api/p/${slug}/s/${SPLASH}/restore`, linkHolder),
    request.post(`/api/p/${slug}/rounds`, linkHolder),
    request.post(`/api/p/${slug}/first-pass`, linkHolder),
    request.post(`/api/p/${slug}/jira-keys`, { headers: { origin: ORIGIN }, data: { keys: [{ number: 1, jiraKey: "X-1" }] } }),
  ];
  for (const res of await Promise.all(teamOnly)) {
    expect(res.status(), res.url()).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
  }
  // Writes from outside the browser need the passcode header.
  const script = await request.post(`/api/p/${slug}/issues`, {
    data: { screenKey: SPLASH, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Logo", body: "x", severity: "P3" },
  });
  expect(script.status()).toBe(403);
});

test("oversized bodies get 413 before they are parsed", async ({ request }) => {
  const big = await request.post(`/api/p/${slug}/suggestions`, {
    headers: { origin: ORIGIN, "content-type": "application/json" },
    data: JSON.stringify({ format: "snag-suggestions@1", project: slug, suggestions: [], pad: "x".repeat(1_100_000) }),
  });
  expect(big.status()).toBe(413);
  expect(((await big.json()) as { error: { code: string } }).error.code).toBe("payload_too_large");

  const issue = await request.post(`/api/p/${slug}/issues`, {
    headers: { origin: ORIGIN },
    data: {
      screenKey: SPLASH,
      target: "design",
      shape: "pin",
      x: 0.5,
      y: 0.5,
      elementName: "Logo",
      body: "x".repeat(70_000),
      severity: "P3",
    },
  });
  expect(issue.status()).toBe(413);
});

test("keyboard: a thread opened from the list takes focus, and Esc gives it back to the row", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(SPLASH));
  await listRow(page, 1).focus();
  await page.keyboard.press("Enter");
  await expect(thread(page, 1)).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(thread(page, 1)).toHaveCount(0);
  await expect(listRow(page, 1)).toBeFocused();
});

test("keyboard: ←/→ on a focused filter changes the filter, not the screen", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(SPLASH));
  const filter = page.getByRole("radiogroup", { name: "Show issues" });
  await filter.getByRole("radio", { name: "Open" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(filter.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
  await expect(filter.getByRole("radio", { name: "All" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(filter.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(new RegExp(`${stepUrl(SPLASH)}$`));
});

test("a typed reply is not lost: Esc asks first", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(SPLASH));
  await listRow(page, 1).click();
  await thread(page, 1).getByLabel("Reply", { exact: true }).fill("Half a thought");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Discard your changes?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(thread(page, 1).getByLabel("Reply", { exact: true })).toHaveValue("Half a thought");
  await thread(page, 1).getByLabel("Reply", { exact: true }).press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(thread(page, 1)).toHaveCount(0);
});

test("team: delete a screen, then undo", async ({ page }) => {
  await rememberName(page);
  await unlock(page);
  await page.goto(stepUrl(WELCOME));
  await onScreen(page, WELCOME);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Delete screen…" }).click();
  const confirm = page.getByRole("dialog", { name: /^Delete screen “/ });
  await expect(confirm).toContainText("its 1 issue is hidden with it");
  await confirm.getByRole("button", { name: "Delete screen" }).click();
  await expect(page).toHaveURL(new RegExp(`${stepUrl(PDP)}$`));
  const left = await page.request.get(`/api/p/${slug}/screens`);
  expect(((await left.json()) as { screens: unknown[] }).screens).toHaveLength(3);
  // Its issue is gone from the exports too.
  expect(await (await page.request.get(`/api/p/${slug}/export.md?status=all`)).text()).not.toContain("Header should be indigo");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(new RegExp(`${stepUrl(WELCOME)}$`));
  await expect(page.getByText(/^Restored /)).toBeVisible();
  const back = await page.request.get(`/api/p/${slug}/screens`);
  expect(((await back.json()) as { screens: unknown[] }).screens).toHaveLength(4);
});

test("team: an archived project is read-only until it is restored", async ({ page }) => {
  await rememberName(page);
  await unlock(page);
  await page.getByRole("button", { name: `Actions for ${PROJECT}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText(/it is now read-only/)).toBeVisible();

  await page.goto(stepUrl(SPLASH));
  await expect(page.getByText("This project is archived, so it is read-only.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Mark reviewed/ })).toHaveCount(0);
  const refused = await page.request.post(`/api/p/${slug}/issues`, {
    headers: { origin: ORIGIN },
    data: { screenKey: SPLASH, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Logo", body: "x", severity: "P3" },
  });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: { message: string } }).error.message).toContain("archived");
  // Reading still works: the dashboard and exports.
  expect((await page.request.get(`/api/p/${slug}/export.md`)).status()).toBe(200);

  await page.goto("/");
  await page.getByRole("button", { name: `Actions for ${PROJECT}` }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(page.getByText(`Restored “${PROJECT}”`)).toBeVisible();
  await createIssue(page, slug, SPLASH, "Logo", "Writable again", "P3");
});
