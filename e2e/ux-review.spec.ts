import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, importSample, onScreen, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

/**
 * B10.1 visual check (opt-in: UX_REVIEW=1). Captures the step view's main states at 1440 and 1280 px into
 * docs/ux-review/ so they can be looked at (and compared after changes).
 */
test.skip(!passcode || !process.env.UX_REVIEW, "UX_REVIEW=1 and TEAM_PASSCODE needed");
test.describe.configure({ mode: "serial", timeout: 180_000 });

const OUT = path.join(__dirname, "..", "docs", "ux-review");
const PDP = SAMPLE_KEYS[2];
let slug = "";

test.beforeAll(async ({ request }) => {
  await cleanup(request);
  await mkdir(OUT, { recursive: true });
});
test.afterAll(async ({ request }) => cleanup(request));

/** Pastes a fake app screenshot: the design itself, a little off, under a dark status bar (like a real device shot). */
async function pasteBuildLikeDesign(page: Page) {
  await page.evaluate(async () => {
    const src = document.querySelector<HTMLImageElement>('img[alt="Design"]')!;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src.src;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const bar = Math.round((54 / 430) * w);
    const canvas = new OffscreenCanvas(w, h + bar);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, w, bar);
    ctx.fillStyle = "#fff";
    ctx.font = `${Math.round(bar * 0.4)}px sans-serif`;
    ctx.fillText("9:41", w * 0.08, bar * 0.65);
    ctx.drawImage(img, 6, bar + 4, w * 0.99, h * 0.99);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.getByText("Build shot added")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible();
}

async function shot(page: Page, name: string) {
  await page.mouse.move(2, 2); // no stray hover tooltips
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

const stepUrl = (key: string, q = "") => `/p/${slug}/s/${key}${q}`;

test("import the sample with both platforms and add an iOS build shot", async ({ page }) => {
  slug = await importSample(page, `UX review ${Date.now()}`, ["ios", "android"]);
  await rememberName(page);
  await page.goto(stepUrl(PDP, "?platform=ios"));
  await onScreen(page, PDP);
  await pasteBuildLikeDesign(page);
});

for (const width of [1440, 1280]) {
  test(`states at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await rememberName(page);
    await page.goto(stepUrl(PDP, "?platform=ios"));
    await onScreen(page, PDP);
    await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible();
    await shot(page, `${width}-side-by-side`);

    await page.getByRole("radiogroup", { name: "Compare mode" }).getByRole("radio", { name: "Overlay" }).click();
    await page.getByRole("button", { name: "Align", exact: true }).click();
    await expect(page.getByRole("region", { name: "Align" })).toBeVisible();
    await shot(page, `${width}-overlay-align`);
    await page.keyboard.press("Escape");
    await page.getByRole("radiogroup", { name: "Compare mode" }).getByRole("radio", { name: "Side by side" }).click();

    await page.getByRole("button", { name: "Tools & shortcuts" }).click();
    await expect(page.getByRole("dialog", { name: "Tools & shortcuts" })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `${width}-help.png`) });
    await page.keyboard.press("Escape");

    await page.evaluate(() => localStorage.removeItem("snag:tour"));
    await page.reload();
    await expect(page.getByTestId("tour")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(OUT, `${width}-tour.png`) });
    await page.getByRole("button", { name: "Skip tips" }).click();

    // Review pills: iOS reviewed, Android not.
    await page.getByRole("button", { name: "Reviewed on iOS" }).click();
    await expect(page.getByRole("button", { name: "Reviewed on iOS" })).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${width}-review-pills.png`), clip: { x: 0, y: 0, width, height: 120 } });
    await page.getByRole("button", { name: "Reviewed on iOS" }).click();
    await expect(page.getByRole("button", { name: "Reviewed on iOS" })).toHaveAttribute("aria-pressed", "false");

    await page.getByRole("radiogroup", { name: "Platform" }).first().getByRole("radio", { name: "Android" }).click();
    await expect(page.getByText("Add Android screenshot")).toBeVisible();
    await shot(page, `${width}-empty-android`);
  });
}
