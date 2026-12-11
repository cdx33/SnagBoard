import { expect, test, type Page } from "@playwright/test";
import { damagedPng, expectedOverlap, heicLike, KINDS, shots, W, pageHeight, type Kind } from "./fixtures/images";
import { cleanup, importSample, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 180_000 });

/**
 * B18.2: stitching must work for what a phone / the iOS Simulator really produces — Display P3, 16-bit, large PNG / JPEG /
 * WebP — and fail by naming the file and the reason (HEIC, damaged). Runs in Chromium and WebKit (playwright.config.ts).
 */
let slug = "";
const LONG = SAMPLE_KEYS[2]; // 101-4, a long screen: the drop zone leads with Stitch
const stepUrl = () => `/p/${slug}/s/${LONG}`;
const seam = (page: Page, n: number) => page.getByRole("slider", { name: `Seam ${n} overlap` });

/** Console errors and page errors, to show the decode problem when a test fails. */
function watch(page: Page) {
  const log: string[] = [];
  page.on("pageerror", (e) => log.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" || (m.type() === "warning" && m.text().includes("[stitch]"))) log.push(`console.${m.type()}: ${m.text()}`);
  });
  return log;
}

const SCROLLS_2 = [0, 1000];
const SCROLLS_5 = [0, 1000, 2000, 3000, 4000];

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E stitch formats ${Date.now()}`);
});

for (const kind of Object.keys(KINDS) as Kind[]) {
  test(`${KINDS[kind].label}: 1290 × 2796 screenshots reach the preview with the right overlap`, async ({ page }) => {
    const log = watch(page);
    await rememberName(page);
    await page.goto(stepUrl());
    await expect(page.getByTestId("build-drop-zone")).toBeVisible();
    await page.getByLabel("Build shot file").setInputFiles(await shots(kind, SCROLLS_2));

    const tray = page.getByTestId("stitch-tray");
    await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(2);
    await tray.getByRole("button", { name: "Stitch (2)" }).click();

    const dialog = page.getByTestId("stitch-dialog");
    const want = expectedOverlap(SCROLLS_2, 0);
    await expect(seam(page, 1), log.join("\n")).toBeVisible({ timeout: 60_000 });
    const got = Number(await seam(page, 1).getAttribute("aria-valuenow"));
    expect(Math.abs(got - want), `seam ${got}, expected ${want}\n${log.join("\n")}`).toBeLessThanOrEqual(KINDS[kind].lossy ? 4 : 0);
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    if (!KINDS[kind].lossy) await expect(dialog.getByTestId("stitch-size")).toHaveText(`1,290 × ${pageHeight(SCROLLS_2).toLocaleString("en")} px`);
    expect(log.filter((l) => l.startsWith("pageerror")), log.join("\n")).toEqual([]);
  });
}

test("PNG bytes with a wrong type (empty / octet-stream) are accepted by content, not by file type", async ({ page }) => {
  await rememberName(page);
  await page.goto(stepUrl());
  const files = (await shots("png-p3", SCROLLS_2)).map((s) => ({ ...s, mimeType: "application/octet-stream" }));
  await page.getByLabel("Build shot file").setInputFiles(files);
  await page.getByTestId("stitch-tray").getByRole("button", { name: "Stitch (2)" }).click();
  await expect(seam(page, 1)).toBeVisible({ timeout: 60_000 });
});

test("HEIC is refused by name with a clear message (no stitch, no upload)", async ({ page }) => {
  const log = watch(page);
  await rememberName(page);
  await page.goto(stepUrl());
  const png = await shots("png", [0]);
  for (const mimeType of ["image/heic", "application/octet-stream"]) {
    await page.getByLabel("Build shot file").setInputFiles([
      { name: "IMG_4321.HEIC", mimeType, buffer: heicLike() },
      png[0]!,
    ]);
    await expect(page.getByText("IMG_4321.HEIC: HEIC isn't supported — export as PNG or JPEG.").first()).toBeVisible();
    // The HEIC file is not in the tray; the PNG is (one screenshot is not enough to stitch).
    await expect(page.getByTestId("stitch-tray").getByTestId("stitch-tray-item")).toHaveCount(1);
    await page.getByTestId("stitch-tray").getByRole("button", { name: "Cancel" }).click();
  }
  // One HEIC alone goes the upload route: same message.
  await page.getByLabel("Build shot file").setInputFiles({ name: "IMG_4321.HEIC", mimeType: "image/heic", buffer: heicLike() });
  await expect(page.getByText("IMG_4321.HEIC: HEIC isn't supported — export as PNG or JPEG.").first()).toBeVisible();
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();
  expect(log.filter((l) => l.startsWith("pageerror"))).toEqual([]);
});

test("a damaged PNG names the screenshot and why, and logs the underlying error", async ({ page }) => {
  const logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  await rememberName(page);
  await page.goto(stepUrl());
  const good = await shots("png", [0]);
  await page.getByLabel("Build shot file").setInputFiles([
    { ...good[0]!, name: "IMG_0001.png" },
    { name: "IMG_0002 damaged.png", mimeType: "image/png", buffer: await damagedPng() },
  ]);
  await page.getByTestId("stitch-tray").getByRole("button", { name: "Stitch (2)" }).click();
  const alert = page.getByTestId("stitch-dialog").getByRole("alert");
  await expect(alert).toContainText("Screenshot 2 (IMG_0002 damaged.png) couldn't be read", { timeout: 30_000 });
  await expect(alert).toContainText("damaged");
  expect(logs.some((l) => l.includes("[stitch] decode failed"))).toBe(true);
});

test("5 Simulator screenshots (Display P3, mixed 8 / 16-bit) stitch and save; re-stitch decodes the stored parts", async ({ page }) => {
  const log = watch(page);
  await rememberName(page);
  await page.goto(stepUrl());
  await page.getByLabel("Build shot file").setInputFiles(await shots(["png-p3", "png-p3-16bit"], SCROLLS_5));
  const tray = page.getByTestId("stitch-tray");
  await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(5);
  await tray.getByRole("button", { name: "Stitch (5)" }).click();

  const dialog = page.getByTestId("stitch-dialog");
  for (let i = 0; i < 4; i++) {
    await expect(seam(page, i + 1), log.join("\n")).toBeVisible({ timeout: 90_000 });
    expect(Number(await seam(page, i + 1).getAttribute("aria-valuenow"))).toBe(expectedOverlap(SCROLLS_5, i));
  }
  await expect(dialog.getByRole("alert")).toHaveCount(0);

  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST", { timeout: 90_000 });
  await dialog.getByRole("button", { name: "Use this" }).click();
  const res = await saved;
  expect(res.status(), log.join("\n")).toBe(201);
  const { buildShot } = (await res.json()) as { buildShot: { width: number; height: number; stitch: { parts: { url: string }[] } } };
  expect(buildShot.width).toBe(W);
  expect(buildShot.height).toBe(pageHeight(SCROLLS_5));
  await expect(dialog).toHaveCount(0);

  // Saved parts are readable cross-origin (storage CORS) — the canvas isn't tainted.
  const origin = await page.evaluate(() => location.origin);
  const head = await page.request.get(buildShot.stitch.parts[0]!.url, { headers: { origin } });
  expect(head.headers()["access-control-allow-origin"]).toBeTruthy();

  // Re-stitch from History: the parts come back from storage.
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("list", { name: "Build shot history" }).getByRole("button", { name: "Re-stitch current build shot" }).click();
  const re = page.getByTestId("stitch-dialog");
  await expect(re.getByRole("heading", { name: "Re-stitch screenshots" })).toBeVisible();
  for (let i = 0; i < 4; i++) {
    await expect(seam(page, i + 1), log.join("\n")).toBeVisible({ timeout: 90_000 });
    expect(Number(await seam(page, i + 1).getAttribute("aria-valuenow"))).toBe(expectedOverlap(SCROLLS_5, i));
  }
  await expect(re.getByRole("alert")).toHaveCount(0);
  expect(log.filter((l) => l.startsWith("pageerror")), log.join("\n")).toEqual([]);
});

for (const mode of ["no Worker", "Worker fails to start"] as const) {
  test(`${mode}: the main thread does the work and gives the same stitched image`, async ({ page }) => {
    const info: string[] = [];
    page.on("console", (m) => m.text().includes("[stitch]") && info.push(m.text()));
    const log = watch(page);
    await page.addInitScript((m) => {
      const blocked = m === "no Worker" ? undefined : class { constructor() { throw new Error("blocked by the test"); } };
      Object.defineProperty(window, "Worker", { value: blocked, configurable: true });
    }, mode);
    await rememberName(page);
    await page.goto(stepUrl());
    await page.getByLabel("Build shot file").setInputFiles(await shots("png-p3-16bit", SCROLLS_2));
    await page.getByTestId("stitch-tray").getByRole("button", { name: "Stitch (2)" }).click();
    await expect(seam(page, 1), log.join("\n")).toBeVisible({ timeout: 60_000 });
    expect(Number(await seam(page, 1).getAttribute("aria-valuenow"))).toBe(expectedOverlap(SCROLLS_2, 0));
    expect(info.some((l) => l.includes("worker unavailable"))).toBe(true);

    const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST", { timeout: 60_000 });
    await page.getByTestId("stitch-dialog").getByRole("button", { name: "Use this" }).click();
    const res = await saved;
    expect(res.status(), log.join("\n")).toBe(201);
    expect(((await res.json()) as { buildShot: { height: number } }).buildShot.height).toBe(pageHeight(SCROLLS_2));
  });
}
