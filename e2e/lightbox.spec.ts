import { expect, test, type Page } from "@playwright/test";
import { cleanup, createIssue, FIXTURE, passcode, rememberName, review, SAMPLE_KEYS, unlock } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

/** B15: design notes (Notes tab, map mark, Features "matched via") and the Lightbox / hover preview / sizes everywhere. */

let slug = "";
const lightbox = (page: Page) => page.getByTestId("lightbox");
const counter = (page: Page) => page.getByTestId("lightbox-counter");

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("wizard: the Pairs and Screens steps enlarge in the Lightbox, then the sample imports", async ({ page }) => {
  await unlock(page);
  await page.goto("/import");
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: "Check the package" })).toBeVisible();
  await page.getByLabel("Project name").fill(`E2E lightbox ${Date.now()}`);
  await page.getByRole("checkbox", { name: "Android" }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("radio", { name: /Full length only/ }).click();

  // Phone/full: a pair opens side by side; ← → don't leave the set (one pair).
  await page.getByRole("button", { name: /Preview pair/ }).click();
  await expect(lightbox(page)).toBeVisible();
  await expect(lightbox(page).getByRole("radio", { name: "Side by side" })).toHaveAttribute("aria-checked", "true");
  await expect(lightbox(page).getByTestId("lightbox-pane")).toHaveCount(2);
  await expect(lightbox(page).getByRole("img", { name: /^Phone:/ })).toBeVisible();
  await lightbox(page).getByRole("radio", { name: "Full", exact: true }).click();
  await expect(lightbox(page).getByTestId("lightbox-pane")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(lightbox(page)).toBeHidden();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  // Pairs step: a pair tile and an identical copy enlarge too.
  await expect(page.getByRole("heading", { name: "Phone vs full length — step 2 of 2" })).toBeVisible();
  await page.getByRole("button", { name: /^Enlarge phone / }).first().click();
  await expect(lightbox(page).getByTestId("lightbox-pane")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.getByRole("listitem", { name: /^Duplicates / }).getByRole("button", { name: /^Enlarge / }).first().click();
  await expect(lightbox(page)).toContainText("Identical copies");
  await page.keyboard.press("Escape");
  // Keep both CARTs: their GWP description becomes a shared component note.
  await page.getByRole("radiogroup", { name: "Duplicates to keep" }).getByRole("radio", { name: "Keep all" }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  // Screens step: every screen in order; →, 100 %, Esc returns focus to the thumbnail.
  await expect(page.getByRole("heading", { name: "Choose screens" })).toBeVisible();
  const first = page.getByRole("button", { name: /^Enlarge / }).first();
  await first.click();
  await expect(lightbox(page)).toBeVisible();
  await expect(counter(page)).toHaveText(/^1 \/ \d+$/);
  await expect(lightbox(page).getByRole("img").first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(/^2 \/ \d+$/);
  await page.keyboard.press("1");
  await expect(page.getByTestId("lightbox-zoom")).toHaveText("100 %");
  await page.keyboard.press("0");
  await expect(page.getByTestId("lightbox-zoom")).not.toHaveText("100 %");
  await page.keyboard.press("Escape");
  await expect(lightbox(page)).toBeHidden();
  await expect(first).toBeFocused();
  // Clicking a thumbnail never toggles its checkbox.
  await expect(page.getByText("Importing 5 screens")).toBeVisible();

  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByTestId("features-detected")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForURL(/\/p\/[A-Za-z0-9]{12}\/s\/\d+-\d+/, { timeout: 90_000 });
  slug = /\/p\/([A-Za-z0-9]{12})\//.exec(page.url())![1]!;
});

test("step: the Notes tab shows own notes grouped, category notes, and shared component notes once", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/101-5`);
  const tab = page.getByRole("tab", { name: /Notes/ });
  await expect(tab).toContainText("2"); // the label and the category note; the shared description isn't counted
  await tab.click();
  const notes = page.getByTestId("design-notes");
  await expect(notes.getByRole("region", { name: "Labels" })).toContainText("Cart with a free gift (GWP reached)");
  await expect(notes.getByRole("region", { name: "Category notes" })).toContainText("Cart content is editable in the CMS.");
  await expect(notes.getByRole("link", { name: /Open in Figma/ }).first()).toHaveAttribute("href", /figma\.com\/design\/.+node-id=/);
  await expect(notes.getByRole("region", { name: "Component descriptions" })).toHaveCount(0);
  const refs = notes.getByRole("region", { name: "Shared component notes" });
  await expect(refs).toContainText("SuperListCell-GWP — shared by 2 screens");
  await expect(refs).not.toContainText("Shows the free gift progress");
  await refs.getByRole("button", { name: "See all shared notes (1)" }).click();
  const all = page.getByTestId("shared-notes");
  await expect(all).toContainText("S1 · SuperListCell-GWP · 2 screens");
  await expect(all).toContainText("Shows the free gift progress in the cart.");
  await page.keyboard.press("Escape");
  await expect(all).toBeHidden();

  await page.goto(`/p/${slug}/s/101-1`);
  await expect(page.getByTestId("design-notes")).toContainText("No design notes for this screen");
});

test("map: notes mark, Enlarge opens the Lightbox over the cards, Esc closes only the Lightbox", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/101-1`);
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(async () => {
    await page.keyboard.press("m");
    await expect(map).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(map.locator('[data-screen-key="101-5"]').getByTestId("map-notes")).toContainText("2");
  await expect(map.locator('[data-screen-key="101-1"]').getByTestId("map-notes")).toHaveCount(0);

  await map.getByTestId("map-enlarge").first().click();
  await expect(lightbox(page)).toBeVisible();
  await expect(counter(page)).toHaveText("1 / 5");
  await page.getByRole("button", { name: "Next image" }).click();
  await expect(counter(page)).toHaveText("2 / 5");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText("1 / 5");
  await page.keyboard.press("Escape");
  await expect(lightbox(page)).toBeHidden();
  await expect(map).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/p/${slug}/s/101-1$`));
});

test("Features: thumbnails open the Lightbox with Open step, matched via notes, size persists, hover preview", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/features`);
  const login = page.locator('[data-testid="feature-row"][data-feature="login-sign-up-forgot-password"]');
  await expect(login).toBeVisible();
  await login.getByRole("button", { name: /Show details/ }).click();
  await expect(login.getByTestId("matched-via-note")).toContainText("matched via annotation: ‘Tap opens sign up · shows: fills’");

  await login.getByRole("button", { name: /^Enlarge / }).first().click();
  await expect(lightbox(page)).toBeVisible();
  const open = lightbox(page).getByRole("link", { name: "Open step" });
  await expect(open).toHaveAttribute("href", new RegExp(`/p/${slug}/s/\\d+-\\d+\\?feature=login-sign-up-forgot-password$`));
  await page.keyboard.press("Escape");

  // Size S/M/L is remembered per browser.
  const size = page.getByRole("radiogroup", { name: "Thumbnail size" });
  await size.getByRole("radio", { name: "L" }).click();
  const thumb = login.getByRole("button", { name: /^Enlarge / }).first();
  await expect(thumb).toHaveCSS("height", "128px");
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Thumbnail size" }).getByRole("radio", { name: "L" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('[data-feature="login-sign-up-forgot-password"]').getByRole("button", { name: /^Enlarge / }).first()).toHaveCSS("height", "128px");

  // Hover preview after the delay.
  await page.locator('[data-feature="login-sign-up-forgot-password"]').getByRole("button", { name: /^Enlarge / }).first().hover();
  await expect(page.getByTestId("hover-preview")).toBeVisible({ timeout: 3000 });
  await page.mouse.move(5, 5);
  await expect(page.getByTestId("hover-preview")).toBeHidden();
});

test("dashboard rows and the thread open the issue card; Screens shows the design", async ({ page }) => {
  await rememberName(page);
  await createIssue(page, slug, "101-2", "Title", "Title is too big", "P2", "ios");
  for (const key of [...SAMPLE_KEYS, "101-6"]) await review(page, slug, key); // both CARTs were kept
  await page.goto(`/p/${slug}/dashboard`);
  const thumb = page.getByTestId("issue-thumb").first();
  await expect(thumb).toBeVisible();
  await thumb.click();
  await expect(lightbox(page)).toBeVisible();
  await expect(lightbox(page).getByRole("radio", { name: "Card" })).toHaveAttribute("aria-checked", "true");
  await expect(lightbox(page).getByRole("img", { name: /^Card of issue #\d+/ })).toBeVisible({ timeout: 20_000 });
  await lightbox(page).getByRole("radio", { name: "Screens" }).click();
  await expect(lightbox(page).getByRole("img", { name: /^Design of / })).toBeVisible();
  await expect(lightbox(page).getByRole("link", { name: "Open issue" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lightbox(page)).toBeHidden();
  await expect(thumb).toBeFocused();

  // The thread's View card.
  await page.getByRole("list", { name: "Issues", exact: true }).getByRole("link").first().click();
  const thread = page.getByTestId("issue-thread");
  await expect(thread).toBeVisible();
  await thread.getByTestId("view-card").click();
  await expect(lightbox(page).getByRole("img", { name: /^Card of issue/ })).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(lightbox(page)).toBeHidden();
  await expect(thread).toBeVisible();
});
