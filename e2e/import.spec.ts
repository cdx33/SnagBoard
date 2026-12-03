import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const FIXTURE = path.join(__dirname, "fixtures", "sample.snagpkg.zip");
const PACKAGE_ID = "pkg_sample0001";
const passcode = process.env.TEAM_PASSCODE ?? "";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ timeout: 120_000 });

type Lookup = { importing: { id: string; slug: string; name: string } | null; ready: { id: string; slug: string; name: string } | null };

async function lookup(request: APIRequestContext): Promise<Lookup> {
  const res = await request.get(`/api/projects/lookup?packageId=${PACKAGE_ID}`, { headers: { "x-snag-passcode": passcode } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as Lookup;
}

/** Remove every project made from the sample package (so a leftover unfinished import can't be resumed by accident). */
async function cleanup(request: APIRequestContext) {
  for (let i = 0; i < 20; i++) {
    const l = await lookup(request);
    const p = l.importing ?? l.ready;
    if (!p) return;
    const res = await request.delete(`/api/projects/${p.id}`, {
      headers: { "x-snag-passcode": passcode },
      data: { confirmName: p.name },
    });
    expect(res.ok()).toBe(true);
  }
}

async function unlock(page: Page) {
  await page.goto("/");
  await page.getByLabel("Team passcode").fill(passcode);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
}

/** Package → Summary → Phone/full (Full length only) → Pairs → Screens; returns at the Screens step. */
async function walkWizard(page: Page, name: string) {
  await page.goto("/import");
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: "Check the package" })).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveValue("Sample app — App Design");
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Phone vs full length — step 1 of 2" })).toBeVisible();
  await page.getByRole("radio", { name: /Full length only/ }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Phone vs full length — step 2 of 2" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: /Keep for/ }).getByRole("radio", { name: "Full", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("radiogroup", { name: "Duplicates to keep" }).getByRole("radio", { name: "Keep first" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Choose screens" })).toBeVisible();
  // 6 screens − phone PDP − second CART duplicate.
  await expect(page.getByText("Importing 4 screens")).toBeVisible();
}

test.beforeEach(async ({ request }) => cleanup(request));
test.afterEach(async ({ request }) => cleanup(request));

test("import the sample package with Full length only", async ({ page, request }) => {
  const name = `E2E import ${Date.now()}`;
  await unlock(page);
  await walkWizard(page, name);
  await page.getByRole("button", { name: "Import", exact: true }).click();

  await page.waitForURL(/\/p\/[A-Za-z0-9]{12}$/, { timeout: 90_000 });
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("4 screens")).toBeVisible();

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
    if (r.url().includes("/api/blob/upload")) uploads++;
  });
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await page.waitForURL(`/p/${before.importing!.slug}`, { timeout: 90_000 });
  expect(uploads).toBe(0); // everything was already uploaded and registered

  await page.goto("/");
  await expect(page.getByRole("listitem", { name })).toHaveCount(1);
  await expect(page.getByRole("listitem", { name })).toContainText("4 screens");
  const after = await lookup(request);
  expect(after.importing).toBeNull();
  expect(after.ready?.id).toBe(before.importing!.id);
});
