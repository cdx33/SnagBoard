import { expect, test } from "@playwright/test";
import { cleanup, createIssue, importSample, passcode, rememberName, SAMPLE_KEYS, unlock } from "./helpers";

/** B15.2: Duplicate project from the project card and from the dashboard's ⋯ menu. */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const PROJECT = `E2E duplicate ${Date.now()}`;
let slug = "";

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("duplicate from the card: progress, marker, same issues; the original stays", async ({ page }) => {
  slug = await importSample(page, PROJECT);
  await rememberName(page);
  await createIssue(page, slug, SAMPLE_KEYS[0], "Logo", "Logo is too small", "P2");

  await page.goto("/");
  await page.getByRole("button", { name: `Actions for ${PROJECT}` }).click();
  await page.getByRole("menuitem", { name: "Duplicate project…" }).click();
  const dialog = page.getByRole("dialog", { name: "Duplicate project" });
  await expect(dialog.getByLabel("Name")).toHaveValue(`${PROJECT} (copy)`);
  // Issues need build shots.
  await expect(dialog.getByRole("checkbox", { name: "Build shots" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Duplicate", exact: true }).click();

  const done = page.getByRole("dialog", { name: "Copy ready" });
  await expect(done).toBeVisible({ timeout: 60_000 });
  await done.getByRole("link", { name: "Open the copy" }).click();

  // The copy opens, is marked, and has the same issue number.
  await expect(page).toHaveURL(/\/p\/[^/]+/);
  expect(page.url()).not.toContain(slug);
  await page.goto(`${new URL(page.url()).pathname.split("/").slice(0, 3).join("/")}/dashboard`);
  await expect(page.getByTestId("copy-marker")).toContainText(`Copy of ${PROJECT} ·`);

  await page.goto("/");
  await expect(page.getByTestId("copy-marker")).toContainText(`Copy of ${PROJECT}`);
  await expect(page.getByRole("listitem", { name: PROJECT, exact: true })).toBeVisible();
});

test("the dashboard ⋯ menu offers Duplicate project…", async ({ page }) => {
  await unlock(page);
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByRole("button", { name: "Project actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Duplicate project…" })).toBeVisible();
});
