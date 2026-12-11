import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { expect, test, type Page } from "@playwright/test";
import { at, cleanup, drag, FIXTURE, importSample, passcode, pasteImage, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B16 precise element targeting on the sample PDP (101-4, 430 × 2000): Details › Size card (40, 800, 350 × 120, auto
 * layout) › Add button (instance, 56, 848, 200 × 48) › ic_heart (icon instance, 72, 860, 24 × 24) › Vector
 * (76, 864, 16 × 16), and Save (text, 104, 864). Hover, levels, comment on the icon, box snap, build via alignment,
 * the export, and the old-package banner.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const KEY = SAMPLE_KEYS[2];
const W = 430;
const H = 2000;
const ICON = { x: 84 / W, y: 872 / H };
const HEART_ID = "I101:4;30:3;7:1";
const HEART_LINK = "node-id=I101-4%3B30-3%3B7-1";
const PATH = "Details › Size card › Add button › ic_heart";

let slug = "";
const stepUrl = () => `/p/${slug}/s/${KEY}`;

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

/** Scrolls the panes so frame y ≈ 872 is in view. */
async function scrollToCard(page: Page) {
  const p = await at(page, "design", ICON.x, ICON.y);
  await page.mouse.move(p.x, Math.min(p.y, 400));
  await page.locator('[data-pane="design"]').evaluate((el, y) => el.scrollBy({ top: y, behavior: "instant" }), Math.max(0, p.y - 400));
}

async function hover(page: Page, target: "design" | "build", nx: number, ny: number) {
  const p = await at(page, target, nx, ny);
  await page.mouse.move(p.x - 3, p.y);
  await page.mouse.move(p.x, p.y, { steps: 2 });
  return p;
}

/** Hovers the icon until the label confirms it (the panes may still settle their scroll), then returns the point. */
async function onIcon(page: Page, target: "design" | "build" = "design", nx = ICON.x) {
  await expect(async () => {
    await scrollToCard(page);
    await hover(page, target, nx, ICON.y);
    await expect(page.getByTestId("inspect-outline")).toHaveAttribute("data-node", HEART_ID, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return at(page, target, nx, ICON.y);
}

async function openStep(page: Page) {
  await rememberName(page);
  await page.goto(stepUrl());
  await expect(page.getByRole("img", { name: "Design" }).first()).toBeVisible();
  await scrollToCard(page);
}

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E targeting ${Date.now()}`);
});

test("hover picks the icon inside the button, with its breadcrumb; [ and ] change the level", async ({ page }) => {
  await openStep(page);
  await expect(page.getByTestId("precise-targeting-banner")).toHaveCount(0);
  await onIcon(page);
  const label = page.getByTestId("inspect-label");
  await expect(label).toHaveAttribute("data-kind", "icon");
  await expect(label).toContainText("ic_heart");
  await expect(page.getByTestId("inspect-breadcrumb")).toHaveText(PATH);
  await expect(page.getByTestId("inspect-outline")).toHaveAttribute("data-node", HEART_ID);
  await expect(page.getByTestId("inspector-kind")).toHaveText("icon");
  await expect(page.getByTestId("inspector-spec")).toContainText("24×24 · fill #FFFFFF");
  await expect(page.getByTestId("inspector-parent")).toContainText("Add button · auto layout horizontal · padding 12/16/12/16 · gap 8");

  await page.keyboard.press("[");
  await expect(label).toContainText("Add button");
  await page.keyboard.press("]");
  await expect(label).toContainText("ic_heart");
  await page.keyboard.press("]");
  await expect(label).toContainText("Vector");
});

test("Ctrl+click goes one level deeper, Alt+click to the parent, Esc cancels", async ({ page }) => {
  await openStep(page);
  let p = await onIcon(page);
  const draft = page.getByRole("dialog", { name: "New comment" });

  await page.keyboard.down("Control");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Control");
  await expect(draft.getByTestId("draft-element")).toContainText("Vector");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);

  p = await onIcon(page);
  await page.keyboard.down("Alt");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Alt");
  await expect(draft.getByTestId("draft-element")).toContainText("Add button");
  await expect(draft.getByTestId("draft-element").locator('[aria-current="true"]')).toHaveText("Add button");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);
});

test("comment on the icon inside the button: the thread shows the element and Open in Figma", async ({ page }) => {
  await openStep(page);
  const p = await onIcon(page);
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await expect(draft.getByTestId("draft-element").locator('[aria-current="true"]')).toHaveText("ic_heart");
  await expect(draft.getByTestId("draft-element")).toContainText("(icon · 24×24)");
  // B17: the spec is only offered ("+ Expected: …", per kind — an icon gets size + colour, never a font).
  await expect(draft.getByTestId("draft-expected-suggestion")).toContainText("24×24 · fill #FFFFFF");
  await expect(draft.getByTestId("draft-expected")).toHaveCount(0);
  // The breadcrumb retargets to an ancestor.
  await draft.getByRole("button", { name: "Add button" }).click();
  await expect(draft.getByTestId("draft-element").locator('[aria-current="true"]')).toHaveText("Add button");
  await expect(draft.getByTestId("draft-element")).toContainText("(container · 200×48)");
  await expect(draft.getByTestId("draft-expected-suggestion")).toContainText("200×48 · background #542338");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);
  const again = await onIcon(page);
  await page.mouse.click(again.x, again.y);
  await expect(draft.getByTestId("draft-element").locator('[aria-current="true"]')).toHaveText("ic_heart");
  await draft.getByLabel("Describe the issue").fill("Heart icon is grey in the app; design is white");
  await draft.getByRole("button", { name: /^Save/ }).click();

  await expect(page.locator('[data-issue-marker="1"]')).toBeVisible({ timeout: 15_000 });
  await page.goto(`${stepUrl()}?issue=1`);
  const thread = page.getByRole("dialog", { name: "Issue #1" });
  await expect(thread.getByTestId("issue-element-path")).toContainText(`${PATH} (icon · 24×24)`);
  await expect(thread.getByTestId("issue-element-spec")).toContainText("24×24 · fill #FFFFFF");
  await expect(thread.getByTestId("issue-element-parent")).toContainText("padding 12/16/12/16 · gap 8");
  await expect(thread.getByTestId("open-in-figma")).toHaveAttribute("href", new RegExp(HEART_LINK.replace(/[%]/g, "%")));
  await expect(thread.getByTestId("open-frame-in-figma")).toHaveAttribute("href", /node-id=101-4$/);
});

test("a drawn box snaps to node edges and picks the smallest node; Shift draws freely", async ({ page }) => {
  await openStep(page);
  await onIcon(page);
  const draft = page.getByRole("dialog", { name: "New comment" });
  // 2 px outside the Add button's edges (56, 848 → 256, 896).
  const from = await at(page, "design", 54 / W, 846 / H);
  const to = await at(page, "design", 258 / W, 898 / H);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.getByTestId("snap-guide").first()).toBeVisible();
  await page.mouse.up();
  await expect(draft.getByTestId("draft-element")).toContainText("Add button");
  await expect(draft.getByTestId("draft-alternatives")).toContainText("Size card");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);

  await page.keyboard.down("Shift");
  await drag(page, from, to);
  await page.keyboard.up("Shift");
  await expect(draft.getByTestId("draft-element")).toContainText("Size card");
  await page.keyboard.press("Escape");
});

test("on the build shot: approximate without alignment, via alignment once aligned", async ({ page }) => {
  await openStep(page);
  await pasteImage(page, W, H, "#542338");
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  const p = await onIcon(page, "build");
  await expect(page.getByTestId("build-target-outline")).toBeVisible();
  await expect(page.getByTestId("build-target-outline").getByTestId("inspect-label")).toContainText("approximate");
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await expect(draft.getByTestId("draft-approx")).toContainText("Approximate — Align the screenshot for precise targeting");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);

  // Align: 3 frame px to the right, saved.
  await page.keyboard.press("o");
  await page.getByRole("button", { name: "Align", exact: true }).click();
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/build-shots/") && r.ok());
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await saved;
  await page.keyboard.press("Escape");
  await page.keyboard.press("o");

  // Design x 84 sits at build x 81 now.
  const q = await onIcon(page, "build", 81 / W);
  await expect(page.getByTestId("build-target-outline").getByTestId("inspect-label")).toContainText("via alignment");
  await page.mouse.click(q.x, q.y);
  await expect(draft.getByTestId("draft-element")).toContainText("via alignment");
  await expect(draft.getByTestId("draft-element").locator('[aria-current="true"]')).toHaveText("ic_heart");
  await page.keyboard.press("Escape");
});

test("the export carries the element path, node id, Figma node link and spec", async ({ page }) => {
  await rememberName(page);
  const md = await (await page.request.get(`/api/p/${slug}/export.md`)).text();
  expect(md).toContain(`- **Element:** ${PATH} (icon · 24×24) · node \`${HEART_ID}\` · [Figma node](`);
  expect(md).toContain(HEART_LINK);
  expect(md).toContain("- **Element spec (from Figma):** 24×24 · fill #FFFFFF");
  expect(md).toContain("- **Parent (from Figma):** Add button · auto layout horizontal · padding 12/16/12/16 · gap 8");
  const json = (await (await page.request.get(`/api/p/${slug}/export.json`)).json()) as { issues: { element: { nodeId: string } | null; links: { figmaNode: string | null } }[] };
  const issue = json.issues.find((i) => i.element?.nodeId === HEART_ID);
  expect(issue?.links.figmaNode).toContain(HEART_LINK);
});

test("an older package (no tree) shows the banner and falls back to named layers", async ({ page, request }) => {
  await cleanup(request);
  // The sample with every screen's `tree` removed, like a package made before B16.
  const zip = await JSZip.loadAsync(await readFile(FIXTURE));
  for (const name of Object.keys(zip.files).filter((n) => n.startsWith("annotations/"))) {
    const a = JSON.parse(await zip.file(name)!.async("string")) as Record<string, unknown>;
    delete a.tree;
    zip.file(name, JSON.stringify(a));
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), "snag-old-"));
  const old = path.join(dir, "sample-old.snagpkg.zip");
  await writeFile(old, await zip.generateAsync({ type: "nodebuffer" }));
  slug = await importSample(page, `E2E old package ${Date.now()}`, ["ios"], old);

  await openStep(page);
  const banner = page.getByTestId("precise-targeting-banner");
  await expect(banner).toContainText("Re-make the package and Refresh design data for precise element targeting");
  await expect(banner.getByRole("button", { name: "Refresh design data" })).toBeVisible();
  // Hover falls back to texts and named layers: no tree label. (The long screen fits the width, so scroll there first.)
  await expect(async () => {
    await scrollToCard(page);
    await hover(page, "design", 100 / W, 824 / H);
    await expect(page.getByTestId("inspect-outline")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByTestId("inspect-label")).toHaveCount(0);
  await banner.getByRole("button", { name: "Hide this tip" }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("img", { name: "Design" }).first()).toBeVisible();
  await expect(page.getByTestId("precise-targeting-banner")).toHaveCount(0);
});
