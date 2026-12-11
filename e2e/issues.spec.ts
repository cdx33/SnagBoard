import { expect, test, type Page } from "@playwright/test";
import { at, cleanup, drag, importSample, NAME, passcode, pasteImage, rememberName, SAMPLE_KEYS, nameElement } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const KEY = SAMPLE_KEYS[0]; // SPLASH SCREEN: 430 × 932 with a "Logo" text layer at (40, 388, 200 × 16)
const LOGO = { x: 140 / 430, y: 396 / 932 };

let slug = "";
const stepUrl = (key: string) => `/p/${slug}/s/${key}`;

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const marker = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^Issue #${n}:`) }).first();
const thread = (page: Page, n: number) => page.getByRole("dialog", { name: `Issue #${n}` });

async function apiIssue(page: Page, n: number) {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { issue: { x: number; y: number; status: string; body: string } }).issue;
}


test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E issues ${Date.now()}`);
});

test("pin on the design: element chip, Cmd+Enter, name gate first time", async ({ page }) => {
  await page.goto(stepUrl(KEY));
  // The element comes from the design tree / annotations at click time: wait until they are loaded.
  await expect(page.getByRole("region", { name: "Fonts" }).first()).toBeVisible();
  const p = await at(page, "design", LOGO.x, LOGO.y);
  await page.mouse.click(p.x, p.y);

  const draft = page.getByRole("dialog", { name: "New comment" });
  await expect(draft).toBeVisible();
  await expect(draft.getByText("On Design")).toBeVisible();
  // B17: the layer under the click is the element chip; the description field has focus.
  await expect(draft.getByTestId("draft-element")).toContainText("Logo");
  await expect(draft.getByLabel("Describe the issue")).toBeFocused();
  await page.keyboard.type("Logo is smaller than in the design");
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(page.getByRole("heading", { name: "What's your name?" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(NAME);
  await page.getByRole("button", { name: "Save name" }).click();

  await expect(marker(page, 1)).toBeVisible({ timeout: 15_000 });
  await expect(draft).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Issues/ })).toContainText("1");
  await expect(page.getByRole("list", { name: "Issues on this screen" })).toContainText("Logo is smaller than in the design");
});

test("box on the design by dragging; Esc with text asks first", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));

  // A draft with text: Esc asks before discarding.
  const p = await at(page, "design", 0.5, 0.2);
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await nameElement(draft, "Background");
  await draft.getByLabel("Describe the issue").fill("Too dark");
  await draft.getByLabel("Describe the issue").press("Escape");
  await expect(page.getByRole("heading", { name: "Discard this comment?" })).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(draft).toHaveCount(0);
  // The dialog's overlay catches presses until its close animation has finished.
  await expect(page.getByRole("heading", { name: "Discard this comment?" })).toHaveCount(0);

  await drag(page, await at(page, "design", 0.1, 0.6), await at(page, "design", 0.6, 0.75));
  await expect(draft).toBeVisible();
  await nameElement(draft, "Hero card");
  await draft.getByLabel("Describe the issue").fill("Corners should be 12 px");
  await draft.getByRole("radio", { name: "P3" }).click();
  await draft.getByRole("button", { name: /Save/ }).click();

  await expect(marker(page, 2)).toBeVisible({ timeout: 15_000 });
  const box = page.locator('[data-issue-marker="2"]');
  const size = await box.boundingBox();
  expect(size!.width).toBeGreaterThan(100);
});

test("pin and box on a build shot", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  await pasteImage(page, 430, 932);
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });

  const p = await at(page, "build", 0.5, 0.3);
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await expect(draft.getByText("On Build")).toBeVisible();
  await nameElement(draft, "Status bar");
  await draft.getByLabel("Describe the issue").fill("Missing on the build");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("issue-layer-build").getByRole("button", { name: /^Issue #3:/ })).toBeVisible({ timeout: 15_000 });

  await drag(page, await at(page, "build", 0.2, 0.5), await at(page, "build", 0.7, 0.6));
  await nameElement(draft, "Banner");
  await draft.getByLabel("Describe the issue").fill("Wrong height");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("issue-layer-build").getByRole("button", { name: /^Issue #4:/ })).toBeVisible({ timeout: 15_000 });
});

test("move a pin, then undo", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  const before = await apiIssue(page, 1);
  const pin = await marker(page, 1).boundingBox();
  const c = { x: pin!.x + pin!.width / 2, y: pin!.y + pin!.height / 2 };

  // A plain click opens the thread and never moves the pin.
  let patches = 0;
  page.on("request", (r) => {
    if (r.method() === "PATCH") patches++;
  });
  await page.mouse.click(c.x, c.y);
  await expect(thread(page, 1)).toBeVisible();
  expect(patches).toBe(0);
  await page.keyboard.press("Escape");
  await expect(thread(page, 1)).toHaveCount(0);

  // Measure again: the canvas may have re-fitted its zoom since.
  const box = (await marker(page, 1).boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const moved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().endsWith(`/issues/1`) && r.ok());
  await drag(page, from, { x: from.x + 60, y: from.y + 40 });
  await moved;
  const after = await apiIssue(page, 1);
  expect(after.x).toBeGreaterThan(before.x + 0.05);

  const undone = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().endsWith(`/issues/1`) && r.ok());
  await page.getByRole("button", { name: "Undo" }).click();
  await undone;
  const restored = await apiIssue(page, 1);
  expect(restored.x).toBeCloseTo(before.x, 6);
  expect(restored.y).toBeCloseTo(before.y, 6);
});

test("resolve and reopen", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  await marker(page, 1).click();
  const t = thread(page, 1);
  await t.getByRole("button", { name: "Resolve" }).click();
  await expect(t.getByText("Resolved", { exact: true })).toBeVisible();
  await expect(t.getByText(`Resolved by ${NAME}`)).toBeVisible({ timeout: 15_000 });
  await t.getByRole("button", { name: "Reopen" }).click();
  await expect(t.getByText("Open", { exact: true })).toBeVisible();
  await expect.poll(async () => (await apiIssue(page, 1)).status).toBe("open");
});

test("delete, then undo", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  await marker(page, 2).click();
  const deleted = page.waitForResponse((r) => r.request().method() === "DELETE" && r.ok());
  await thread(page, 2).getByRole("button", { name: "Delete" }).click();
  await expect(marker(page, 2)).toHaveCount(0);
  await deleted;
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(marker(page, 2)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Restored #2")).toBeVisible();
});

test("replies", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl(KEY));
  await marker(page, 3).click();
  const t = thread(page, 3);
  await t.getByLabel("Reply", { exact: true }).fill("Checked on iOS too");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(t.getByRole("region", { name: "Replies" })).toContainText("Checked on iOS too");
});

test("?issue= opens and centres the issue, even from another screen", async ({ page }) => {
  await rememberName(page);
  await page.goto(`${stepUrl(KEY)}?issue=2`);
  await expect(thread(page, 2)).toBeVisible();
  await expect(thread(page, 2).getByTestId("issue-element")).toHaveText("Hero card");

  // A link to an issue on another screen goes to its screen.
  await page.goto(`${stepUrl(SAMPLE_KEYS[1])}?issue=1`);
  await expect(page).toHaveURL(`${stepUrl(KEY)}?issue=1`);
  await expect(thread(page, 1)).toBeVisible();
  const pin = await marker(page, 1).boundingBox();
  const pane = await page.locator('[data-pane="design"]').boundingBox();
  expect(pin!.y).toBeGreaterThan(pane!.y);
  expect(pin!.y).toBeLessThan(pane!.y + pane!.height);

  // Closing the thread clears the URL.
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(stepUrl(KEY));
});

test("conflict: a stale edit shows the conflict toast and keeps its text", async ({ page, context }) => {
  await rememberName(page);
  const other = await context.newPage();
  await page.goto(`${stepUrl(KEY)}?issue=1`);
  await other.goto(`${stepUrl(KEY)}?issue=1`);

  // B starts editing first (stale version)…
  await thread(other, 1).getByRole("button", { name: "Edit" }).click();
  await thread(other, 1).getByLabel("Describe the issue").fill("Edited in B");

  // …A saves.
  await thread(page, 1).getByRole("button", { name: "Edit" }).click();
  await thread(page, 1).getByLabel("Describe the issue").fill("Edited in A");
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());
  await thread(page, 1).getByRole("button", { name: "Save changes" }).click();
  await saved;

  // B's save conflicts: toast, latest row shown, B's text kept in the box.
  await thread(other, 1).getByRole("button", { name: "Save changes" }).click();
  await expect(other.getByText("Someone else changed this — updated to the latest")).toBeVisible();
  await expect(thread(other, 1).getByLabel("Describe the issue")).toHaveValue("Edited in B");
  // Saving again (now on the latest version) works.
  await thread(other, 1).getByRole("button", { name: "Save changes" }).click();
  await expect(thread(other, 1).getByTestId("issue-body")).toHaveText("Edited in B");
  await expect.poll(async () => (await apiIssue(page, 1)).body).toBe("Edited in B");
});
