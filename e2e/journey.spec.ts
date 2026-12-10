import { expect, test, type Page } from "@playwright/test";
import { exportSchema } from "../shared/export-schema";
import { at, cleanup, download, drag, importSample, onScreen, passcode, pasteImage, rememberName, SAMPLE_KEYS, nameElement } from "./helpers";

/**
 * The whole team flow on the sample package, in one go (B08):
 * import → review every screen (issues + a build shot) → first pass → dashboard → round 2 re-check
 * → exports → paste Claude suggestions (reject all + undo, accept all) → paste Jira keys.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 180_000 });

const [SPLASH, WELCOME, PDP, CART] = SAMPLE_KEYS;
const LOGO = { x: 140 / 430, y: 396 / 932 }; // the "Logo" text layer on the splash screen

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

const tile = (page: Page, id: string) => page.getByTestId(`tile-${id}`);
const draft = (page: Page) => page.getByRole("dialog", { name: "New comment" });
const issueList = (page: Page) => page.getByRole("list", { name: "Issues", exact: true });

async function addComment(page: Page, element: string, body: string, severity?: "P1" | "P3") {
  const d = draft(page);
  await expect(d).toBeVisible();
  await nameElement(d, element);
  await d.getByLabel("Describe the issue").fill(body);
  if (severity) await d.getByRole("radio", { name: severity }).click();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(d).toHaveCount(0);
}

test("the full journey", async ({ page }) => {
  // 1. Import (unlocks as team on the way).
  const slug = await importSample(page, `E2E journey ${Date.now()}`);
  const step = (key: string) => new RegExp(`/p/${slug}/s/${key}(\\?.*)?$`);
  const dashboard = `/p/${slug}/dashboard`;
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${SPLASH}`);

  // 2. Splash: a pin on the design (the element under the click), a build shot by paste, a box on the build.
  await expect(page.getByRole("region", { name: "Fonts" }).first()).toBeVisible();
  const p = await at(page, "design", LOGO.x, LOGO.y);
  await page.mouse.click(p.x, p.y);
  await expect(draft(page).getByTestId("draft-element")).toContainText("Logo");
  await page.keyboard.type("Logo is smaller than in the design");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: /^Issue #1:/ }).first()).toBeVisible({ timeout: 15_000 });

  await pasteImage(page, 430, 932);
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await drag(page, await at(page, "build", 0.2, 0.5), await at(page, "build", 0.7, 0.6));
  await addComment(page, "Banner", "Banner is taller than in the design", "P3");
  await expect(page.getByTestId("issue-layer-build").getByRole("button", { name: /^Issue #2:/ })).toBeVisible({ timeout: 15_000 });

  // 3. Review every screen with "Mark reviewed & next"; one more issue on the welcome screen.
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await expect(page).toHaveURL(step(WELCOME));
  await onScreen(page, WELCOME);
  const w = await at(page, "design", 0.5, 0.1);
  await page.mouse.click(w.x, w.y);
  await addComment(page, "Header", "Header should be indigo", "P1");
  await expect(page.getByRole("button", { name: /^Issue #3:/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await expect(page).toHaveURL(step(PDP));
  await onScreen(page, PDP);
  await page.getByRole("button", { name: "Mark reviewed & next" }).click();
  await expect(page).toHaveURL(step(CART));
  await onScreen(page, CART);

  // 4. The last review completes the first pass.
  await page.getByRole("button", { name: "Mark reviewed", exact: true }).click();
  const firstPass = page.getByRole("dialog", { name: /First pass complete/ });
  await expect(firstPass).toContainText("3 issues found");
  await firstPass.getByRole("button", { name: "Open the dashboard" }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard}$`));

  // 5. Dashboard.
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 3");
  await expect(tile(page, "new")).toContainText("3");
  await expect(page.getByTestId("round-title")).toHaveText("Round 1 · first build");
  await expect(issueList(page).getByRole("link")).toHaveCount(3);

  // 6. Round 2: re-check — #1 still there, #2 fixed, #3 still there.
  await page.getByRole("button", { name: "Start new round" }).click();
  await page.getByRole("dialog", { name: "Start round 2?" }).getByRole("button", { name: "Start round 2" }).click();
  await expect(page.getByTestId("round-title")).toHaveText("Round 2");
  await expect(page.getByTestId("recheck-title-ios")).toHaveText("re-checked 0 / 3 open issues");
  await page.getByRole("link", { name: "Start re-check" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${SPLASH}\\?recheck=1`));
  await page.getByRole("button", { name: "Still there: #1" }).click();
  await page.getByRole("button", { name: "Fixed: #2" }).click();
  await expect(page.getByTestId("recheck-progress")).toHaveText("Re-check: 2 / 3");
  await page.getByRole("button", { name: "Next screen to re-check" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}\\?recheck=1`));
  await page.getByRole("button", { name: "Still there: #3" }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard}$`));
  await expect(page.getByTestId("round-title")).toHaveText("Round 2");
  await expect(page.getByTestId("recheck-title-ios")).toHaveText("re-checked 3 / 3 open issues");
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 2");
  await expect(tile(page, "persisting")).toContainText("2");
  await expect(tile(page, "resolved")).toContainText("1");

  // 7. Exports (default filter: open issues).
  const md = await download(page, "export-report");
  expect(md.text).toContain("### SNAG-1 · P2 · ");
  expect(md.text).toContain("### SNAG-3 · P1 · ");
  expect(md.text).not.toContain("### SNAG-2 ·");
  const csv = await download(page, "export-csv");
  expect(csv.text).toContain(`snag-${slug}-3,ios,,,SNAG-3,`);
  const json = exportSchema.parse(JSON.parse((await download(page, "export-json")).text));
  expect(json.issues.map((i) => i.number)).toEqual([1, 3]);
  expect(json.screens).toHaveLength(4);
  await download(page, "export-brief");

  // 8. Paste from Claude (suggestions): two on the welcome screen, one on the cart.
  const suggestion = (screenKey: string, elementName: string) => ({
    screenKey,
    target: "design",
    shape: "pin",
    x: 0.3,
    y: 0.3,
    elementName,
    body: `${elementName} looks different from the design.`,
    severity: "P2",
  });
  const payload = {
    format: "snag-suggestions@1",
    project: slug,
    suggestions: [suggestion(WELCOME, "Title"), suggestion(WELCOME, "Subtitle"), suggestion(CART, "Total")],
  };
  await page.getByRole("button", { name: "Paste from Claude", exact: true }).click();
  const pasteDialog = page.getByRole("dialog", { name: "Paste from Claude" });
  await pasteDialog.getByLabel("Pasted text").fill(JSON.stringify(payload));
  await pasteDialog.getByRole("button", { name: "Check" }).click();
  await pasteDialog.getByRole("button", { name: "Add 3 suggestions" }).click();
  await expect(pasteDialog).toBeHidden();
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 3");

  // Reject all on the welcome screen, undo it, then accept all there.
  await tile(page, "suggested").click();
  const groups = page.getByTestId("suggested-groups");
  await expect(groups.getByRole("link")).toHaveCount(3);
  const welcomeGroup = groups.getByRole("region").first();
  await welcomeGroup.getByRole("button", { name: "Reject all" }).click();
  await expect(page.getByText("Rejected 2 suggestions")).toBeVisible();
  await expect(groups.getByRole("link")).toHaveCount(1);
  await page.locator("[data-sonner-toast]", { hasText: "Rejected 2 suggestions" }).getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Undone")).toBeVisible();
  await expect(groups.getByRole("link")).toHaveCount(3);
  await groups
    .getByRole("region")
    .first()
    .getByRole("button", { name: /Accept all on this screen \(2\)/ })
    .click();
  await expect(groups.getByRole("link")).toHaveCount(1);
  await page.goto(dashboard);
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 4");
  await expect(tile(page, "suggested")).toHaveAttribute("aria-label", "Suggested: 1");

  // 9. Paste Jira keys → chips in the issue list.
  await page.getByRole("button", { name: "Paste Jira keys" }).click();
  const jira = page.getByRole("dialog", { name: "Paste Jira keys" });
  await jira.getByLabel("Pasted text").fill("#1 JRN-1\n#3 JRN-3");
  await jira.getByRole("button", { name: "Check" }).click();
  await jira.getByRole("button", { name: "Set 2 keys" }).click();
  await expect(jira).toBeHidden();
  await expect(issueList(page)).toContainText("JRN-1");
  await expect(issueList(page)).toContainText("JRN-3");
});
