import { expect, test, type Page } from "@playwright/test";
import { at, cleanup, importSample, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B17 comment form (SPEC §6.2) on the sample PDP (101-4): the element chip shows the hover target and retargets via
 * its breadcrumb; Custom… and ✕; Expected is only offered (per kind) until clicked; the type is detected from the
 * description and can be cleared; ⌘↵ saves; nothing is attached by itself.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

const KEY = SAMPLE_KEYS[2];
const W = 430;
const H = 2000;
const ICON = { x: 84 / W, y: 872 / H }; // ic_heart (icon, 24 × 24) inside Add button (container, 200 × 48)
const HEART_ID = "I101:4;30:3;7:1";
const PRICE = { x: 140 / W, y: 632 / H }; // "Price" text, white Gotham Medium 14/16

let slug = "";

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const draft = (page: Page) => page.getByRole("dialog", { name: "New comment" });
const current = (page: Page) => draft(page).getByTestId("draft-element").locator('[aria-current="true"]');

async function clickIcon(page: Page) {
  await expect(async () => {
    const p = await at(page, "design", ICON.x, ICON.y);
    await page.mouse.move(p.x, Math.min(p.y, 400));
    await page.locator('[data-pane="design"]').evaluate((el, y) => el.scrollBy({ top: y, behavior: "instant" }), Math.max(0, p.y - 400));
    const q = await at(page, "design", ICON.x, ICON.y);
    await page.mouse.move(q.x - 3, q.y);
    await page.mouse.move(q.x, q.y, { steps: 2 });
    await expect(page.getByTestId("inspect-outline")).toHaveAttribute("data-node", HEART_ID, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  const p = await at(page, "design", ICON.x, ICON.y);
  await page.mouse.click(p.x, p.y);
  await expect(draft(page)).toBeVisible();
}

async function clickPrice(page: Page) {
  await expect(page.getByRole("region", { name: "Fonts" }).first()).toBeVisible();
  const p = await at(page, "design", PRICE.x, PRICE.y);
  await page.mouse.move(p.x, Math.min(p.y, 400));
  await page.locator('[data-pane="design"]').evaluate((el, y) => el.scrollBy({ top: y, behavior: "instant" }), Math.max(0, p.y - 400));
  const q = await at(page, "design", PRICE.x, PRICE.y);
  await page.mouse.click(q.x, q.y);
  await expect(draft(page)).toBeVisible();
}

async function saveWithCmdEnter(page: Page): Promise<number> {
  const created = page.waitForResponse((r) => r.request().method() === "POST" && /\/issues$/.test(new URL(r.url()).pathname) && r.ok());
  await page.keyboard.press("ControlOrMeta+Enter");
  const body = (await (await created).json()) as { issue: { number: number } };
  await expect(draft(page)).toHaveCount(0);
  return body.issue.number;
}

async function apiIssue(page: Page, n: number) {
  const res = await page.request.get(`/api/p/${slug}/issues/${n}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { issue: Record<string, unknown> }).issue;
}

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E comment form ${Date.now()}`);
});

test("element chip, per-kind Expected suggestion, detected type, ⌘↵ — nothing attached by itself", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${KEY}`);
  await expect(page.getByRole("img", { name: "Design" }).first()).toBeVisible();
  await clickIcon(page);

  // The chip shows the hover target; the description has focus.
  await expect(current(page)).toHaveText("ic_heart");
  await expect(draft(page).getByTestId("draft-element")).toContainText("(icon · 24×24)");
  await expect(draft(page).getByLabel("Describe the issue")).toBeFocused();
  // An icon is offered size + colour, never a font; nothing is attached yet.
  const suggestion = draft(page).getByTestId("draft-expected-suggestion");
  await expect(suggestion).toContainText("24×24 · fill #FFFFFF");
  await expect(suggestion).not.toContainText("Gotham");
  await expect(draft(page).getByTestId("draft-expected")).toHaveCount(0);

  // Retarget through the breadcrumb: the container's suggestion is size, background, radius, padding / gap.
  await draft(page).getByRole("button", { name: "Add button" }).click();
  await expect(current(page)).toHaveText("Add button");
  await expect(suggestion).toContainText("200×48 · background #542338");
  await expect(suggestion).toContainText("radius 8 · padding 12/16/12/16 · gap 8");

  // Attach, remove, attach again.
  await suggestion.click();
  const attached = draft(page).getByTestId("draft-expected");
  await expect(attached).toContainText("200×48 · background #542338");
  await attached.getByRole("button", { name: "Remove expected specs" }).click();
  await expect(attached).toHaveCount(0);
  await suggestion.click();
  await expect(attached).toBeVisible();

  // Type: detected as you type, shown faint; picking the same type again clears it and stops detection.
  const description = draft(page).getByLabel("Describe the issue");
  await description.fill("Button background is the wrong colour");
  const type = draft(page).getByTestId("draft-type");
  await expect(type).toHaveAttribute("data-type", "colour");
  await expect(type).toHaveAttribute("data-auto", "true");
  await type.click();
  await page.getByRole("group", { name: "Type" }).getByRole("button", { name: "Colour" }).click();
  await expect(type).not.toHaveAttribute("data-type");
  await description.fill("Button background is the wrong colour, font too");
  await expect(type).not.toHaveAttribute("data-type");
  await type.click();
  await page.getByRole("group", { name: "Type" }).getByRole("button", { name: "Colour" }).click();
  await expect(type).toHaveAttribute("data-type", "colour");
  await expect(type).not.toHaveAttribute("data-auto");

  await description.focus();
  const n = await saveWithCmdEnter(page);
  const issue = await apiIssue(page, n);
  expect(issue).toMatchObject({ elementName: "Add button", type: "colour", severity: "P2", featureId: null, autoData: null });
  expect(issue.expectedSpecs).toMatchObject({ kind: "layer", nodeKind: "container" });
});

test("Custom… names the element (no Expected offered); ✕ clears it and the description names the issue", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${KEY}`);
  await expect(page.getByRole("img", { name: "Design" }).first()).toBeVisible();
  await clickPrice(page);
  // A text element is offered its font + colour.
  await expect(current(page)).toHaveText("Price");
  await expect(draft(page).getByTestId("draft-expected-suggestion")).toContainText("Gotham Medium 14/16");

  await draft(page).getByRole("button", { name: "Custom…" }).click();
  const input = draft(page).getByLabel("Element name");
  await input.fill("Wishlist heart");
  await input.press("Enter");
  await expect(draft(page).getByTestId("draft-element-name")).toContainText("Wishlist heart");
  await expect(draft(page).getByTestId("draft-expected-suggestion")).toHaveCount(0);

  await draft(page).getByRole("button", { name: "Clear the element" }).click();
  await expect(draft(page).getByTestId("draft-element")).toContainText("No element");
  await draft(page).getByLabel("Describe the issue").fill("Heart icon is missing on the size card");
  await expect(draft(page).getByTestId("draft-type")).toHaveAttribute("data-type", "missing");
  await draft(page).getByRole("radio", { name: "P1" }).click();
  await draft(page).getByLabel("Describe the issue").focus();
  const n = await saveWithCmdEnter(page);
  const issue = await apiIssue(page, n);
  expect(issue).toMatchObject({ element: null, elementName: "Heart icon is missing on the size card", type: "missing", severity: "P1", expectedSpecs: null, featureId: null });
});
