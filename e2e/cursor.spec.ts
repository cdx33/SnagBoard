import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, download, importSample, ORIGIN, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B17 Fix in Cursor (SPEC §9.1) and the Cursor rules file (§9.5): a single task from the thread (Copy task marks it
 * sent; Copy image falls back to a download when the browser refuses image clipboard writes), a batch ZIP from the
 * issue-list selection, and the rules page.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const [SPLASH, WELCOME] = SAMPLE_KEYS;
let slug = "";

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const dialog = (page: Page) => page.getByTestId("fix-in-cursor-dialog");

async function lastSentTo(page: Page, n: number) {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  return ((await res.json()) as { issue: { lastSentTo: string | null } }).issue.lastSentTo;
}

test("setup: import, three issues, first pass done", async ({ page }) => {
  slug = await importSample(page, `E2E cursor ${Date.now()}`);
  await rememberName(page);
  await createIssue(page, slug, SPLASH, "Logo", "Logo colour should be #542338", "P2");
  await createIssue(page, slug, SPLASH, "Background", "Background is too dark", "P3");
  await createIssue(page, slug, WELCOME, "Header", "Header text is missing", "P1");
  const res = await page.request.post(`/api/p/${slug}/first-pass`, { headers: { origin: ORIGIN } });
  expect(res.ok()).toBe(true);
});

test("thread → Fix in Cursor: structured task, Copy task marks it sent, Copy image falls back to a download", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${SPLASH}?issue=1`);
  const thread = page.getByRole("dialog", { name: "Issue #1" });
  await thread.getByTestId("fix-in-cursor").click();

  const preview = dialog(page).getByTestId("cursor-preview");
  await expect(preview).toContainText("# SNAG-1 — SPLASH SCREEN › Logo");
  for (const section of ["## Summary", "## Where", "## Reported", "## Expected", "## Measured", "## Acceptance criteria", "## Steps for you"]) {
    await expect(preview).toContainText(section);
  }
  await expect(preview).toContainText("None attached — compare with the Figma layer.");

  expect(await lastSentTo(page, 1)).toBeNull();
  await dialog(page).getByTestId("cursor-copy-task").click();
  await expect(page.getByText("Marked as sent to Fix in Cursor.")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("# SNAG-1 — SPLASH SCREEN › Logo");
  expect(copied).toContain("## Image");
  expect(copied).toContain("Attached separately (SNAG-1.png).");
  expect(copied).toContain("<!-- snag-tasks@7");
  await expect.poll(() => lastSentTo(page, 1)).toBe("fix-in-cursor");

  // The browser refuses image clipboard writes → the card is downloaded instead; Copy image doesn't mark sent.
  expect(await lastSentTo(page, 2)).toBeNull();
  await page.evaluate(() => {
    navigator.clipboard.write = () => Promise.reject(new Error("not allowed"));
  });
  const [dl] = await Promise.all([page.waitForEvent("download"), dialog(page).getByTestId("cursor-copy-image").click()]);
  expect(dl.suggestedFilename()).toBe("SNAG-1.png");
  const png = await readFile(await dl.path());
  expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  await expect(page.getByText("downloaded SNAG-1.png instead")).toBeVisible();
});

test("issue-list selection → Fix in Cursor (2) → Download ZIP with tasks.md and the cards; both marked sent", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByRole("checkbox", { name: "Select #2" }).click();
  await page.getByRole("checkbox", { name: "Select #3" }).click();
  await page.getByTestId("cursor-selection").click();

  const preview = dialog(page).getByTestId("cursor-preview");
  await expect(preview).toContainText("# Fix in Cursor — ");
  await expect(preview).toContainText("- Tasks: 2 · grouped by screen, then feature");
  await expect(preview).toContainText("### SNAG-2 — ");
  await expect(dialog(page).getByTestId("cursor-copy-image")).toHaveCount(0);

  const [dl] = await Promise.all([page.waitForEvent("download"), dialog(page).getByTestId("cursor-download").click()]);
  expect(dl.suggestedFilename()).toMatch(/^snag-cursor-[a-z0-9]+-\d{8}\.zip$/i);
  const zip = await JSZip.loadAsync(await readFile(await dl.path()));
  expect(Object.keys(zip.files).sort()).toEqual(["SNAG-2.png", "SNAG-3.png", "tasks.md"]);
  const tasks = await zip.file("tasks.md")!.async("string");
  expect(tasks).toContain("## Steps for you");
  expect(tasks).toMatch(/## SPLASH SCREEN · step 1 › No feature/);
  expect(tasks).toMatch(/## .+ · step 2 › No feature/);
  await expect.poll(() => lastSentTo(page, 2)).toBe("fix-in-cursor");
  await expect.poll(() => lastSentTo(page, 3)).toBe("fix-in-cursor");
});

test("Outputs → Cursor rules: the .mdc file with Copy, Download and install steps", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByTestId("cursor-rules-link").click();
  await expect(page).toHaveURL(new RegExp(`/p/${slug}/cursor-rules$`));
  await expect(page.getByText(".cursor/rules/").first()).toBeVisible();
  const text = page.getByTestId("cursor-rules-text");
  await expect(text).toContainText("alwaysApply: false");
  await expect(text).toContainText("Compare first");

  await page.getByTestId("cursor-rules-copy").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("# Snagboard tasks");
  const file = await download(page, "cursor-rules-download");
  expect(file.name).toBe("snagboard.mdc");
  expect(file.text).toMatch(/^---\ndescription: /);
  expect(file.text).toContain("Never invent values");
});
