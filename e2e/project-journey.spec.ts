import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, importSample, onScreen, ORIGIN, passcode, pasteImage, rememberName, review, SAMPLE_KEYS } from "./helpers";

/**
 * B13: the project journey (SPEC §8.4) on the sample, following only the Next step where it can:
 * Imported → Features skipped (Undo) → Screenshots → Review → Triage (suggestions → confirm severity → hand-off)
 * → Fixing → round 2 goes back to Screenshots → Re-check → Ready for sign-off.
 */
test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 240_000 });

const [SPLASH, WELCOME] = SAMPLE_KEYS;
const team = { "x-snag-passcode": passcode, origin: ORIGIN };

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

let slug = "";
const card = (page: Page) => page.getByTestId("journey-card");
const stage = (page: Page, id: string) => page.getByTestId(`stage-${id}`);
const next = (page: Page) => page.getByTestId("next-step");

async function expectStage(page: Page, id: string, status: "done" | "current" | "todo" | "skipped") {
  await expect(stage(page, id)).toHaveAttribute("data-status", status);
}

async function addShot(page: Page, key: string) {
  await page.goto(`/p/${slug}/s/${key}?platform=ios`);
  await onScreen(page, key);
  // Wait for the upload itself: in round 2 the round 1 shot is already on screen.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith(`/s/${key}/build-shots`) && r.ok(), { timeout: 30_000 });
  await pasteImage(page, 430, 932);
  await saved;
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible();
}

const dashboard = () => `/p/${slug}/dashboard`;

test("the journey follows the project from import to sign-off", async ({ page }) => {
  // ---- Imported; Screenshots is current; the next step says how many are missing.
  slug = await importSample(page, `E2E project journey ${Date.now()}`);
  await rememberName(page);
  await page.goto(dashboard());
  await expect(card(page)).toBeVisible();
  await expectStage(page, "imported", "done");
  await expectStage(page, "screenshots", "current");
  await expectStage(page, "triage", "todo");
  await expect(next(page)).toContainText("4 screens still need a screenshot.");
  await expect(page.getByTestId("journey-compact")).toContainText("3/8");

  // ---- Features (optional): Skip, Undo, Skip again — logged and reversible.
  await stage(page, "features").click();
  await page.getByTestId("stage-detail").getByRole("button", { name: "Skip", exact: true }).click();
  await expectStage(page, "features", "skipped");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expectStage(page, "features", "todo");
  await page.getByTestId("stage-detail").getByRole("button", { name: "Skip", exact: true }).click();
  await expectStage(page, "features", "skipped");

  // ---- The guide opens from the card.
  await card(page).getByRole("button", { name: "How it works" }).click();
  const guide = page.getByTestId("guide");
  await expect(guide).toContainText("Triage & hand off");
  await expect(guide.locator("[aria-current='step']")).toContainText("Screenshots");
  await page.keyboard.press("Escape");

  // ---- Screenshots: the next-step button opens the first screen missing one.
  await next(page).getByTestId("next-step-primary").click();
  await expect(page).toHaveURL(new RegExp(`/s/${SPLASH}\\?platform=ios`));
  await onScreen(page, SPLASH);
  const banner = page.getByTestId("next-step-banner");
  await expect(banner).toContainText("4 screens still need a screenshot.");
  await banner.getByRole("button", { name: "Hide the next step" }).click();
  await expect(banner).toBeHidden();
  await pasteImage(page, 430, 932);
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("screen-status")).toContainText("Not reviewed");
  for (const key of SAMPLE_KEYS.slice(1)) await addShot(page, key);
  await page.reload();
  await onScreen(page, SAMPLE_KEYS[3]);
  await expect(page.getByTestId("next-step-banner")).toContainText("screens to review"); // a new rule shows again
  await expect(page.getByTestId("journey-compact")).toContainText("4/8");

  // ---- Review: two human issues (confirmed) and one Claude suggestion, all on WELCOME; then every screen reviewed.
  await createIssue(page, slug, WELCOME, "Header", "Wrong colour", "P1");
  await createIssue(page, slug, WELCOME, "Button", "Label is not centred", "P3");
  const pasted = await page.request.post(`/api/p/${slug}/suggestions`, {
    headers: team,
    data: {
      format: "snag-suggestions@1",
      project: slug,
      suggestions: [{ screenKey: WELCOME, target: "design", shape: "pin", x: 0.3, y: 0.3, elementName: "Title", body: "Title is bolder than the design.", severity: "P2" }],
    },
  });
  expect(pasted.ok()).toBe(true);
  for (const key of SAMPLE_KEYS) await review(page, slug, key);

  // ---- Triage 1/3: suggestions first.
  await page.goto(dashboard());
  await expectStage(page, "review", "done");
  await expectStage(page, "triage", "current");
  await expect(next(page)).toContainText("Claude suggested 1 issue — accept or reject it.");
  await next(page).getByTestId("next-step-primary").click();
  await expect(page).toHaveURL(/status=suggested/);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/accept") && r.ok()),
    page.getByTestId("suggested-groups").getByRole("button", { name: /Accept all on this screen/ }).click(),
  ]);

  // ---- Triage 2/3: Claude's P2 needs a person to confirm its severity — in the thread.
  await page.goto(dashboard());
  await expect(next(page)).toContainText("1 P1/P2 issue from Claude needs the severity confirmed.");
  await page.goto(`/p/${slug}/s/${WELCOME}?platform=ios&issue=3`);
  const thread = page.getByTestId("issue-thread");
  await expect(thread.getByTestId("severity-unconfirmed")).toBeVisible();
  await thread.getByTestId("confirm-severity").click();
  await expect(thread.getByTestId("severity-unconfirmed")).toBeHidden();
  await expect(thread.getByTestId("issue-timeline")).toContainText("Severity confirmed");

  // ---- Triage 3/3: nothing handed off yet → Mark handed off (secondary link).
  await page.goto(dashboard());
  await expect(next(page)).toContainText("3 open issues haven't been sent to Jira or a Venn proposal.");
  await next(page).getByRole("button", { name: "Mark handed off" }).click();
  await expectStage(page, "triage", "done");

  // ---- Fixing: one P1/P2 open → Start new round (team).
  await expectStage(page, "fixing", "current");
  await expect(next(page)).toContainText("Waiting for fixes.");
  await next(page).getByTestId("next-step-primary").click();
  await page.getByRole("dialog", { name: "Start round 2?" }).getByRole("button", { name: "Start round 2" }).click();
  await expect(page.getByText("Round 2 started")).toBeVisible();

  // ---- Round 2 moves the journey back: only WELCOME needs a new screenshot; the rest is an optional spot-check.
  await expectStage(page, "screenshots", "current");
  await expectStage(page, "triage", "done");
  await expect(next(page)).toContainText("1 screen to re-check needs a round 2 screenshot.");
  await stage(page, "screenshots").click();
  await expect(page.getByTestId("stage-detail")).toContainText("To re-check: 0 / 1 have a round 2 screenshot");
  await expect(page.getByTestId("stage-detail")).toContainText("Spot-check for regressions (optional): 0 / 3");
  await addShot(page, WELCOME);

  // ---- Re-check: Fixing is done ("the build is here"), Re-check is current.
  await page.goto(dashboard());
  await expectStage(page, "fixing", "done");
  await expectStage(page, "recheck", "current");
  await expect(next(page)).toContainText("issues from earlier rounds to re-check.");
  await next(page).getByTestId("next-step-primary").click();
  await expect(page).toHaveURL(new RegExp(`/s/${WELCOME}\\?recheck=1`));
  for (const n of [1, 2, 3]) {
    const fixed = page.getByRole("button", { name: `Fixed: #${n}` });
    await fixed.click();
    await expect(fixed).toBeHidden();
  }

  // ---- Ready for sign-off, with the round report and client update.
  await page.goto(dashboard());
  await expectStage(page, "signoff", "done");
  await expect(next(page)).toContainText("No open P1/P2 issues — ready for sign-off.");
  await expect(next(page).getByRole("button", { name: "Round report" })).toBeVisible();
  await expect(next(page).getByRole("button", { name: "Client update" })).toBeVisible();
  await expect(page.getByTestId("journey-compact")).toContainText("8/8");

  // ---- Activity, the thread timeline, and the map's status filter agree.
  const activity = page.getByTestId("activity-card");
  await expect(activity).toContainText("round 2 started");
  await expect(activity).toContainText("reviewed 4 screens");
  await page.goto(`/p/${slug}/s/${WELCOME}?platform=ios&issue=1`);
  await expect(page.getByTestId("issue-timeline")).toContainText("Verified fixed on iOS in round 2");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Map" }).first().click();
  await page.getByRole("radio", { name: "All fixed" }).click();
  await expect(page.getByTestId("map-card")).toHaveCount(1);
  await expect(page.getByTestId("map-card")).toHaveAttribute("data-screen-key", WELCOME);
});
