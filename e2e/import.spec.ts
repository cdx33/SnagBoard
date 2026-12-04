import { expect, test } from "@playwright/test";
import { cleanup, FIXTURE, lookup, passcode, SAMPLE_KEYS, unlock, walkWizard } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ request }) => cleanup(request));
test.afterEach(async ({ request }) => cleanup(request));

test("import the sample package with Full length only", async ({ page, request }) => {
  const name = `E2E import ${Date.now()}`;
  await unlock(page);
  await walkWizard(page, name);
  await page.getByRole("button", { name: "Import", exact: true }).click();

  // A finished import opens the first step.
  await page.waitForURL(new RegExp(`/p/[A-Za-z0-9]{12}/s/${SAMPLE_KEYS[0]}$`), { timeout: 90_000 });
  await expect(page.getByText("Step 1 / 4")).toBeVisible();

  await page.goto("/");
  const card = page.getByRole("listitem", { name });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("4 screens");
  await expect(card).not.toContainText("Import incomplete");

  const l = await lookup(request);
  expect(l.importing).toBeNull();
  expect(l.ready?.name).toBe(name);
});

test("an interrupted import resumes instead of duplicating", async ({ page, request }) => {
  const name = `E2E resume ${Date.now()}`;
  await unlock(page);
  await walkWizard(page, name);

  // Simulate the tab dying right before the end: every upload and registration happens, finish fails.
  await page.route("**/api/projects/*/finish", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "Simulated outage." } }) }),
  );
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The import stopped" })).toBeVisible({ timeout: 90_000 });
  await page.unroute("**/api/projects/*/finish");

  const before = await lookup(request);
  expect(before.importing?.name).toBe(name);

  await page.goto("/");
  const card = page.getByRole("listitem", { name });
  await expect(card).toContainText("Import incomplete");
  await card.getByRole("link", { name: "Resume", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resume import" })).toBeVisible();

  let uploads = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/uploads")) uploads++;
  });
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await page.waitForURL(`/p/${before.importing!.slug}/s/${SAMPLE_KEYS[0]}`, { timeout: 90_000 });
  expect(uploads).toBe(0); // everything was already uploaded and registered

  await page.goto("/");
  await expect(page.getByRole("listitem", { name })).toHaveCount(1);
  await expect(page.getByRole("listitem", { name })).toContainText("4 screens");
  const after = await lookup(request);
  expect(after.importing).toBeNull();
  expect(after.ready?.id).toBe(before.importing!.id);
});

test("phone/full step shows the pairs, updates live and opens a preview", async ({ page }) => {
  await unlock(page);
  await page.goto("/import");
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: "Check the package" })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Phone vs full length — step 1 of 2" })).toBeVisible();

  const kept = page.locator('[data-fate="kept"]');
  const leftOut = page.getByRole("list", { name: "Detected pairs" }).locator('[data-fate="left-out"]');
  await expect(leftOut).toHaveCount(1);
  await page.getByRole("radio", { name: /Phone view only/ }).click();
  await expect(leftOut).toHaveCount(1);
  await expect(page.getByRole("radio", { name: /Phone view only/ })).toContainText("leaves out 1 full-length screen");
  await page.getByRole("radio", { name: /^Both/ }).click();
  await expect(leftOut).toHaveCount(0);
  await expect(kept.first()).toContainText("Kept");

  await page.getByRole("button", { name: /Preview pair/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
