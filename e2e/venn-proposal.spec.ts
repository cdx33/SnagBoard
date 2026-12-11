import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, download, importSample, ORIGIN, passcode, rememberName, SAMPLE_KEYS, unlock } from "./helpers";

/**
 * B19 Fix with Venn proposal (SPEC §9.1) and the Cursor rules file (§9.5): the team sets the project's Venn store; a link
 * holder opens a single task from the thread (platform preselected, options remembered, Copy task marks it sent), a batch
 * ZIP from the issue-list selection, the proposal-link write-back via Paste from Claude (chip, timeline), removal by the
 * team, and the rules page.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const [SPLASH, WELCOME] = SAMPLE_KEYS;
const PROPOSAL = "https://store-editor.example.com/proposals/e2e-1";
let slug = "";

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const dialog = (page: Page) => page.getByTestId("venn-dialog");

async function apiIssue(page: Page, n: number) {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  return ((await res.json()) as { issue: { lastSentTo: string | null; proposalUrl: string | null } }).issue;
}

test("setup: import with both platforms, three issues, first pass done", async ({ page }) => {
  slug = await importSample(page, `E2E venn ${Date.now()}`, ["ios", "android"]);
  await rememberName(page);
  await createIssue(page, slug, SPLASH, "Logo", "Logo colour should be #542338", "P2", "ios");
  await createIssue(page, slug, SPLASH, "Background", "Background is too dark", "P3", "ios");
  await createIssue(page, slug, WELCOME, "Header", "Header text is missing", "P1", "android");
  const res = await page.request.post(`/api/p/${slug}/first-pass`, { headers: { origin: ORIGIN } });
  expect(res.ok()).toBe(true);
});

test("team: Outputs → Venn store saves the UAT key and comparison stores", async ({ page }) => {
  await unlock(page);
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByTestId("venn-store-button").click();
  const d = page.getByTestId("venn-store-dialog");
  await d.getByLabel(/Store key/i).fill("sculpted-uat");
  await d.getByLabel(/Comparison stores/i).fill("other-uat, third-uat");
  await d.getByTestId("venn-store-dialog-save").click();
  await expect(page.getByTestId("venn-store-button")).toHaveText("Venn store: sculpted-uat");
});

test("thread → Fix with Venn proposal: platform preselected, options change the task, Copy task marks it sent", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${SPLASH}?issue=1&platform=ios`);
  await page.getByRole("dialog", { name: "Issue #1" }).getByTestId("fix-with-venn").click();

  const preview = dialog(page).getByTestId("venn-preview");
  await expect(preview).toContainText("SNAG-1 · P2 · iOS · SPLASH SCREEN › Logo");
  await expect(preview).toContainText("Store: sculpted-uat (Venn MCP)");
  await expect(preview).toContainText("Problem: Logo colour should be #542338. Not reported on Android.");
  await expect(preview).toContainText("Create a draft and wait for my OK.");
  await expect(preview).not.toContainText("http");
  await expect(dialog(page).getByRole("radio", { name: "iOS" })).toBeChecked();
  // A link holder can't save the store to the project.
  await expect(dialog(page).getByTestId("venn-store-save")).toHaveCount(0);

  await dialog(page).getByTestId("venn-opt-submit").click();
  await expect(preview).toContainText("Then submit_proposal and give me the review URL.");
  await dialog(page).getByTestId("venn-opt-issue").click();
  await expect(preview).toContainText(`Snagboard issue: `);
  await dialog(page).getByTestId("venn-opt-compare").click();
  // All of the project's comparison stores are ticked at first; untick one.
  await expect(preview).toContainText("Before proposing, check how other-uat, third-uat configure this");
  await dialog(page).getByTestId("venn-compare-stores").getByText("third-uat").click();
  await expect(preview).toContainText("Before proposing, check how other-uat configure this");

  expect((await apiIssue(page, 1)).lastSentTo).toBeNull();
  await dialog(page).getByTestId("venn-copy-task").click();
  await expect(page.getByText("Marked as sent to Fix with Venn proposal.")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Store: sculpted-uat (Venn MCP)");
  expect(copied).toContain("Write back: SNAG-1 → proposal <review URL>");
  await expect.poll(async () => (await apiIssue(page, 1)).lastSentTo).toBe("fix-with-venn-proposal");

  // Options are remembered in this browser; a store typed here is kept per project (this browser only).
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("dialog", { name: "Issue #1" }).getByTestId("fix-with-venn").click();
  await expect(dialog(page).getByTestId("venn-preview")).toContainText("Then submit_proposal");
  await dialog(page).getByTestId("venn-store").fill("mine-uat");
  await dialog(page).getByTestId("venn-store").press("Enter");
  await expect(dialog(page).getByTestId("venn-preview")).toContainText("Store: mine-uat (Venn MCP)");
});

test("issue-list selection → Fix with Venn proposal (2) → Download ZIP with tasks.md and the cards; both marked sent", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/dashboard`);
  for (const n of [2, 3]) {
    const box = page.getByRole("checkbox", { name: `Select #${n}` });
    await expect(async () => {
      if ((await box.getAttribute("aria-checked")) !== "true") await box.click();
      await expect(box).toBeChecked({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
  }
  await expect(page.getByTestId("venn-selection")).toContainText("(2)");
  await page.getByTestId("venn-selection").click();

  const preview = dialog(page).getByTestId("venn-preview");
  await expect(preview).toContainText("# Fix with Venn proposal — ");
  await expect(preview).toContainText("Issues: 2 · grouped by screen · Platform: as reported");
  await expect(preview).toContainText("- SNAG-3 · P1 · Android · ");
  await expect(dialog(page).getByRole("radio", { name: "As reported" })).toBeChecked();
  await expect(dialog(page).getByTestId("venn-copy-image")).toHaveCount(0);

  const [dl] = await Promise.all([page.waitForEvent("download"), dialog(page).getByTestId("venn-download").click()]);
  expect(dl.suggestedFilename()).toMatch(/^snag-venn-[a-z0-9]+-\d{8}\.zip$/i);
  const zip = await JSZip.loadAsync(await readFile(await dl.path()));
  expect(Object.keys(zip.files).sort()).toEqual(["SNAG-2.png", "SNAG-3.png", "tasks.md"]);
  const tasks = await zip.file("tasks.md")!.async("string");
  expect(tasks).toContain("<!-- snag-tasks@8 -->");
  expect(tasks).toContain("Write back one line per issue: SNAG-n → proposal <review URL>");
  await expect.poll(async () => (await apiIssue(page, 2)).lastSentTo).toBe("fix-with-venn-proposal");
  await expect.poll(async () => (await apiIssue(page, 3)).lastSentTo).toBe("fix-with-venn-proposal");
});

test("Paste from Claude: a link holder writes back a proposal link → chip in the list and thread, 'Proposal created' on the timeline", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByRole("button", { name: "Paste from Claude", exact: true }).click();
  const paste = page.getByRole("dialog", { name: "Paste from Claude" });
  await paste.getByLabel("Pasted text").fill(["Done — one draft proposal.", "", `SNAG-1 → proposal ${PROPOSAL}`, "SNAG-3 → no proposal (code change needed)"].join("\n"));
  await expect(paste.getByTestId("paste-format")).toContainText("Proposal links");
  await paste.getByRole("button", { name: "Check" }).click();
  await expect(paste.getByRole("table", { name: "Proposal links preview" })).toContainText(PROPOSAL);
  await paste.getByTestId("set-proposals").click();
  await expect(page.getByText("Set 1 proposal link")).toBeVisible();
  await expect.poll(async () => (await apiIssue(page, 1)).proposalUrl).toBe(PROPOSAL);

  await page.reload();
  await expect(page.getByTestId("row-proposal")).toHaveCount(1);
  await expect(page.getByTestId("row-proposal")).toHaveAttribute("href", PROPOSAL);

  await page.goto(`/p/${slug}/s/${SPLASH}?issue=1&platform=ios`);
  const thread = page.getByRole("dialog", { name: "Issue #1" });
  await expect(thread.getByTestId("thread-proposal")).toBeVisible();
  await expect(thread.getByTestId("thread-proposal-remove")).toHaveCount(0); // removing is team only
  await expect(thread.getByTestId("timeline-proposal")).toHaveAttribute("href", PROPOSAL);
  await expect(thread.getByTestId("issue-timeline")).toContainText("Proposal created");

  // The API refuses a removal without team access.
  const res = await page.request.patch(`/api/p/${slug}/issues/1`, { headers: { origin: ORIGIN }, data: { proposalUrl: null } });
  expect(res.status()).toBe(401);
});

test("team removes the proposal link from the thread (Undo offered)", async ({ page }) => {
  await unlock(page);
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${SPLASH}?issue=1&platform=ios`);
  const thread = page.getByRole("dialog", { name: "Issue #1" });
  await thread.getByTestId("thread-proposal-remove").click();
  await expect(thread.getByTestId("thread-proposal")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect.poll(async () => (await apiIssue(page, 1)).proposalUrl).toBeNull();
});

test("Outputs → Cursor rules: the Venn .mdc file with Copy, Download and install steps", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto(`/p/${slug}/dashboard`);
  await page.getByTestId("cursor-rules-link").click();
  await expect(page).toHaveURL(new RegExp(`/p/${slug}/cursor-rules$`));
  await expect(page.getByText(".cursor/rules/").first()).toBeVisible();
  const text = page.getByTestId("cursor-rules-text");
  await expect(text).toContainText("alwaysApply: false");
  await expect(text).toContainText("Venn MCP");

  await page.getByTestId("cursor-rules-copy").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("DRAFTS");
  const file = await download(page, "cursor-rules-download");
  expect(file.name).toBe("snagboard.mdc");
  expect(file.text).toMatch(/^---\ndescription: /);
  expect(file.text).toContain("**Never** write production config");
});
