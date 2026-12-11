import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { cleanup, importSample, passcode, pasteImage, rememberName, SAMPLE_KEYS } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 150_000 });

/** B18 Stitch (SPEC §6.1): 3 overlapping screenshots of the long sample screen (430 × 2000) → one build shot. */
let slug = "";
const LONG = SAMPLE_KEYS[2]; // 101-4, 2000 px tall (> 1.5 × the 932 px viewport)
const stepUrl = () => `/p/${slug}/s/${LONG}`;

const W = 430;
const H = 2000;
const VIEWPORT = 932;
const STATUS = 54;
const TAB = 80;
const INNER = VIEWPORT - STATUS - TAB; // 798
/** Scroll positions of the 3 screenshots; the last one ends exactly where the page's tab bar starts. */
const SCROLLS = [0, 500, H - STATUS - TAB - INNER];
/** A solid blue block low on the page (only in the third screenshot). */
const BLUE = { top: 1600, bottom: 1880 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** The whole page: status bar, textured content (stripes + "text" rows), blue block, tab bar. RGB raw. */
function pageRaw(): Buffer {
  const rand = rng(7);
  const px = Buffer.alloc(W * H * 3);
  let base: [number, number, number] = [230, 230, 230];
  for (let y = 0; y < H; y++) {
    if (y % 41 === 0) base = [80 + Math.floor(rand() * 160), 80 + Math.floor(rand() * 160), 80 + Math.floor(rand() * 160)];
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let c: [number, number, number];
      if (y < STATUS) c = x > 20 && x < 70 && y > 18 && y < 36 ? [20, 20, 20] : [250, 250, 250];
      else if (y >= H - TAB) c = (Math.floor(x / 43) + Math.floor(y / 20)) % 2 ? [40, 40, 60] : [245, 245, 250];
      else if (y >= BLUE.top && y < BLUE.bottom) c = [0, 64, 255];
      else {
        const ink = y % 11 < 4 && rand() < 0.3 ? -100 : 0;
        const n = Math.floor(rand() * 12);
        c = [base[0] + ink + n, base[1] + ink + n, base[2] + ink + n];
      }
      px[i] = Math.max(0, Math.min(255, c[0]));
      px[i + 1] = Math.max(0, Math.min(255, c[1]));
      px[i + 2] = Math.max(0, Math.min(255, c[2]));
    }
  }
  return px;
}

/** Screenshot at scroll `s`: the page's status bar, content from STATUS + s, the page's tab bar. */
async function screenshot(page: Buffer, s: number): Promise<Buffer> {
  const out = Buffer.alloc(W * VIEWPORT * 3);
  const row = W * 3;
  page.copy(out, 0, 0, STATUS * row);
  page.copy(out, STATUS * row, (STATUS + s) * row, (STATUS + s + INNER) * row);
  page.copy(out, (STATUS + INNER) * row, (H - TAB) * row, H * row);
  return sharp(out, { raw: { width: W, height: VIEWPORT, channels: 3 } }).png().toBuffer();
}

async function parts() {
  const p = pageRaw();
  return Promise.all(SCROLLS.map(async (s, i) => ({ name: `IMG_000${i + 1}.png`, mimeType: "image/png", buffer: await screenshot(p, s) })));
}

const seam = (page: Page, n: number) => page.getByRole("slider", { name: `Seam ${n} overlap` });

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E stitch ${Date.now()}`);
});

test("a long screen fits the width, leads with Stitch, and pastes go into an open tray", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  // Fit = fit width on a long screen: the design scrolls vertically.
  const design = page.locator('[data-pane="design"]');
  await expect.poll(() => design.evaluate((el) => el.scrollHeight > el.clientHeight + 200)).toBe(true);
  const zone = page.getByTestId("build-drop-zone");
  await expect(zone.getByText("Long screen — add 2–6 overlapping screenshots")).toBeVisible();

  await zone.getByRole("button", { name: "Stitch screenshots" }).click();
  const tray = page.getByTestId("stitch-tray");
  await expect(tray).toBeVisible();
  await pasteImage(page, W, VIEWPORT);
  await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(1);
  await expect(tray.getByRole("button", { name: "Stitch (1)" })).toBeDisabled();
  await tray.getByRole("button", { name: "Cancel" }).click();
  await expect(tray).toHaveCount(0);
  // Nothing was uploaded.
  await expect(zone).toBeVisible();
});

test("drop 3 parts → preview → adjust a seam → Use this → pin on the lower part → the card crops it", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();

  // Three files at once open the tray in file order.
  const files = await parts();
  await page.getByLabel("Build shot file").setInputFiles([files[2]!, files[0]!, files[1]!]);
  const tray = page.getByTestId("stitch-tray");
  await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(3);
  for (const [i, name] of ["IMG_0001.png", "IMG_0002.png", "IMG_0003.png"].entries()) {
    await expect(tray.getByRole("img").nth(i)).toHaveAttribute("alt", `Screenshot ${i + 1}: ${name}`);
  }
  // Reorder and back (keyboard buttons).
  await tray.getByRole("button", { name: "Move screenshot 1 later" }).click();
  await expect(tray.getByRole("img").nth(0)).toHaveAttribute("alt", "Screenshot 1: IMG_0002.png");
  await tray.getByRole("button", { name: "Move screenshot 2 earlier" }).click();
  await expect(tray.getByRole("img").nth(0)).toHaveAttribute("alt", "Screenshot 1: IMG_0001.png");
  await tray.getByRole("button", { name: "Stitch (3)" }).click();

  // Preview: the detected seams match how the screenshots were taken; the image is the page's height.
  const dialog = page.getByTestId("stitch-dialog");
  await expect(seam(page, 1)).toHaveAttribute("aria-valuenow", String(INNER - (SCROLLS[1]! - SCROLLS[0]!)), { timeout: 20_000 });
  await expect(seam(page, 2)).toHaveAttribute("aria-valuenow", String(INNER - (SCROLLS[2]! - SCROLLS[1]!)));
  await expect(dialog.getByTestId("stitch-size")).toHaveText(`430 × 2,000 px`);
  await expect(dialog.getByText(`Top bar ${STATUS} px on the first, bottom bar ${TAB} px on the last`)).toBeVisible();

  // ↓ moves seam 2 down by 1 px (Shift = 10): overlap 230 → 227.
  await seam(page, 2).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(seam(page, 2)).toHaveAttribute("aria-valuenow", "227");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(seam(page, 2)).toHaveAttribute("aria-valuenow", "227");
  await expect(dialog.getByTestId("stitch-size")).toHaveText(`430 × 2,003 px`);

  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Use this" }).click();
  const res = await saved;
  expect(res.status()).toBe(201);
  const { buildShot } = (await res.json()) as { buildShot: { height: number; stitch: { parts: unknown[]; seams: { overlap: number }[] } } };
  expect(buildShot.height).toBe(2003);
  expect(buildShot.stitch.parts).toHaveLength(3);
  expect(buildShot.stitch.seams.map((s) => s.overlap)).toEqual([298, 227]);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("stitched-chip")).toContainText("Stitched · 3");
  await expect(page.getByTestId("stitch-tray")).toHaveCount(0);

  // Sync scroll works with the stitched shot.
  const buildPane = page.locator('[data-pane="build"]');
  await page.locator('[data-pane="design"]').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect.poll(() => buildPane.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);

  // A pin on the lower part (the blue block, only in screenshot 3).
  const shot = page.locator('[data-canvas-target="build"]');
  const box = (await shot.boundingBox())!;
  const y = box.y + box.height * ((BLUE.top + 140) / 2003);
  await page.mouse.click(box.x + box.width / 2, y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  await expect(draft.getByText("On Build")).toBeVisible();
  await draft.getByLabel("Describe the issue").fill("Blue block should be indigo");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("issue-layer-build").getByRole("button", { name: /^Issue #1:/ })).toBeVisible({ timeout: 15_000 });

  // The card's build crop (right half) shows the blue block.
  const card = await page.request.get(`/api/p/${slug}/issues/1/card.png`);
  expect(card.ok()).toBe(true);
  const { data, info } = await sharp(await card.body()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const blueShare = (from: number, to: number) => {
    let blue = 0;
    let all = 0;
    for (let yy = 0; yy < info.height; yy++) {
      for (let x = from; x < to; x++) {
        const i = (yy * info.width + x) * 3;
        all++;
        if (data[i]! < 40 && data[i + 1]! > 30 && data[i + 1]! < 100 && data[i + 2]! > 200) blue++;
      }
    }
    return blue / all;
  };
  expect(blueShare(Math.floor(info.width / 2), info.width)).toBeGreaterThan(0.15);
  expect(blueShare(0, Math.floor(info.width / 2))).toBeLessThan(0.02);
});

test("re-stitch from history opens the saved parts and seams and saves a new shot", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  await page.getByRole("button", { name: "History" }).click();
  const history = page.getByRole("list", { name: "Build shot history" });
  await expect(history.getByText("Stitched from 3 screenshots")).toBeVisible();
  await history.getByRole("button", { name: "Re-stitch current build shot" }).click();

  const dialog = page.getByTestId("stitch-dialog");
  await expect(dialog.getByRole("heading", { name: "Re-stitch screenshots" })).toBeVisible();
  await expect(seam(page, 1)).toHaveAttribute("aria-valuenow", "298", { timeout: 20_000 });
  await expect(seam(page, 2)).toHaveAttribute("aria-valuenow", "227");
  await seam(page, 2).focus();
  await page.keyboard.press("ArrowUp");
  await expect(seam(page, 2)).toHaveAttribute("aria-valuenow", "228");

  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Use this" }).click();
  expect((await saved).status()).toBe(201);
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "History" }).click();
  await expect(history.getByText("Stitched from 3 screenshots")).toHaveCount(2);
  const shots = await page.request.get(`/api/p/${slug}/s/${LONG}/build-shots?platform=ios`);
  const list = ((await shots.json()) as { buildShots: { height: number; stitch: { parts: { url: string }[] } }[] }).buildShots;
  expect(list[0]!.height).toBe(2002);
  // The re-stitch reuses the stored parts (no new upload).
  expect(list[0]!.stitch.parts.map((p) => p.url)).toEqual(list[1]!.stitch.parts.map((p) => p.url));
});
