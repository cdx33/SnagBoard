import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, importSample, passcode, SAMPLE_KEYS } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

let slug = "";
const stepUrl = (key: string) => `/p/${slug}/s/${key}`;

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

/** A grey PNG of the given size (same ratio as the design → no aspect warning). */
function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#8a8a8a" } }).png().toBuffer();
}

async function pasteImage(page: Page, width: number, height: number) {
  await page.evaluate(
    async ({ width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c0c0c0";
      ctx.fillRect(0, 0, width, height);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    { width, height },
  );
}

test("import the sample, then open the project on its first screen", async ({ page }) => {
  slug = await importSample(page, `E2E step ${Date.now()}`);
  // Fresh browser (no remembered screen): the project opens on the first unreviewed screen.
  await page.context().clearCookies();
  await page.goto(`/p/${slug}`);
  await expect(page).toHaveURL(stepUrl(SAMPLE_KEYS[0]));
  await expect(page.getByText("Step 1 / 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "SPLASH SCREEN" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Design" })).toBeVisible();
});

test("next / previous with the arrow keys", async ({ page }) => {
  await page.goto(stepUrl(SAMPLE_KEYS[0]));
  await expect(page.getByText("Step 1 / 4")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(stepUrl(SAMPLE_KEYS[1]));
  await expect(page.getByText("Step 2 / 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "WELCOME" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Step 3 / 4")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(stepUrl(SAMPLE_KEYS[1]));
  // Browser back goes to the previous step too.
  await page.goBack();
  await expect(page.getByText("Step 3 / 4")).toBeVisible();
});

test("mark reviewed with R", async ({ page }) => {
  await page.goto(stepUrl(SAMPLE_KEYS[1]));
  const reviewed = page.getByRole("button", { name: "Reviewed", exact: true });
  await expect(reviewed).toHaveAttribute("aria-pressed", "false");
  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${SAMPLE_KEYS[1]}/reviewed`) && r.ok());
  await page.keyboard.press("r");
  await expect(reviewed).toHaveAttribute("aria-pressed", "true");
  await saved;
  await page.reload();
  await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("upload a build shot via the file input and via paste", async ({ page }) => {
  await page.goto(stepUrl(SAMPLE_KEYS[2]));
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();

  // First upload asks for the reviewer's name.
  await page.getByLabel("Build shot file").setInputFiles({ name: "build.png", mimeType: "image/png", buffer: await png(430, 2000) });
  await expect(page.getByRole("heading", { name: "What's your name?" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("E2E Tester");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Build shot added")).toBeVisible();

  // Paste anywhere on the step replaces it (a phone-sized shot on a long design → aspect warning).
  await pasteImage(page, 430, 932);
  await expect(page.getByText(/Looks like a different screen size/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Different size")).toBeVisible();

  await page.getByRole("button", { name: "History" }).click();
  const history = page.getByRole("list", { name: "Build shot history" });
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await history.getByRole("button", { name: /Older · round 1/ }).click();
  await expect(page.getByText("Viewing an older build shot")).toBeVisible();
  await page.getByRole("button", { name: "Back to current" }).click();
  await expect(page.getByText("Viewing an older build shot")).toHaveCount(0);
});

test("reload resumes on the same screen", async ({ page }) => {
  await page.goto(stepUrl(SAMPLE_KEYS[3]));
  await expect(page.getByText("Step 4 / 4")).toBeVisible();
  // Saved once the page is interactive (localStorage + cookie mirror).
  await expect.poll(() => page.evaluate((s) => localStorage.getItem(`snag:last:${s}`), slug)).toBe(SAMPLE_KEYS[3]);
  await page.goto(`/p/${slug}`);
  await expect(page).toHaveURL(stepUrl(SAMPLE_KEYS[3]));
  await expect(page.getByText("Resumed where you left off")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Step 4 / 4")).toBeVisible();
});

test("share copies the current URL", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto(stepUrl(SAMPLE_KEYS[2]));
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
});
