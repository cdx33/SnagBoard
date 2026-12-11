import { expect, test, type Page } from "@playwright/test";
import { expectedOverlap, shots, type Shot } from "./fixtures/images";
import { cleanup, importSample, passcode, rememberName, SAMPLE_KEYS } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 180_000 });

/**
 * B18.3: pasted files, and files dragged from the iOS Simulator / the macOS screenshot thumbnail, are temporary: they stop being
 * readable once the paste / drop event is over ("A requested file or directory could not be found…", NotFoundError). The app must
 * read each file into memory inside the event and use only its copies afterwards.
 */
let slug = "";
const LONG = SAMPLE_KEYS[2]; // 101-4, a long screen: the drop zone leads with Stitch
const stepUrl = () => `/p/${slug}/s/${LONG}`;
const seam = (page: Page, n: number) => page.getByRole("slider", { name: `Seam ${n} overlap` });
const SCROLLS = [0, 1000];

type Sent = Shot & { /** Unreadable from the start (already gone when the event fires). */ broken?: boolean };

/**
 * Fires a real `paste` (on the body) or `drop` (on the build drop zone) event carrying these files. Inside the event the files
 * can be read; the moment `dispatchEvent` returns they are "gone": arrayBuffer / slice / stream / text reject with NotFoundError
 * and nothing can make an object URL of them that loads. `broken` files are gone before the event.
 */
async function fireTemporary(page: Page, kind: "paste" | "drop", files: readonly Sent[]) {
  const payload = files.map((f) => ({ name: f.name, mimeType: f.mimeType, b64: f.buffer.toString("base64"), broken: Boolean(f.broken) }));
  await page.evaluate(
    ({ kind, payload }) => {
      let live = true;
      const files = payload.map((p) => {
        const bytes = Uint8Array.from(atob(p.b64), (c) => c.charCodeAt(0));
        const file = new File([bytes], p.name, { type: p.mimeType });
        const gone = () => new DOMException("A requested file or directory could not be found at the time an operation was processed.", "NotFoundError");
        const real = { arrayBuffer: file.arrayBuffer.bind(file), slice: file.slice.bind(file), stream: file.stream.bind(file), text: file.text.bind(file) };
        const guard = <T,>(fn: () => T): T | Promise<never> => (live && !p.broken ? fn() : Promise.reject(gone()));
        Object.defineProperties(file, {
          arrayBuffer: { value: () => guard(real.arrayBuffer) },
          stream: { value: () => guard(real.stream) },
          text: { value: () => guard(real.text) },
          // A Blob made from `file.slice` / `new Blob([file])` would be read later too: slicing after the event throws.
          slice: { value: (...a: [number?, number?, string?]) => { if (!live || p.broken) throw gone(); return real.slice(...a); } },
        });
        return file;
      });
      const data = { files, types: ["Files"], items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })) };
      const event = new Event(kind, { bubbles: true, cancelable: true });
      Object.defineProperty(event, kind === "paste" ? "clipboardData" : "dataTransfer", { value: data });
      const target = kind === "paste" ? document.body : document.querySelector('[data-testid="build-drop-zone"]')!;
      target.dispatchEvent(event);
      live = false; // the event is over: the temporary files are gone
    },
    { kind, payload },
  );
}

function watch(page: Page) {
  const log: string[] = [];
  page.on("pageerror", (e) => log.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") log.push(`console.error: ${m.text()}`);
  });
  return log;
}

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("import the sample", async ({ page }) => {
  slug = await importSample(page, `E2E stitch temp files ${Date.now()}`);
});

async function expectStitchesFrom(page: Page, files: readonly Sent[]) {
  const tray = page.getByTestId("stitch-tray");
  await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(files.length);
  // Thumbnails come from in-memory copies (blob: URLs) and really load.
  for (const [i, f] of files.entries()) {
    const img = tray.getByRole("img").nth(i);
    await expect(img).toHaveAttribute("alt", `Screenshot ${i + 1}: ${f.name}`);
    await expect(img).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
  await tray.getByRole("button", { name: `Stitch (${files.length})` }).click();
  await expect(seam(page, 1)).toBeVisible({ timeout: 60_000 });
  expect(Math.abs(Number(await seam(page, 1).getAttribute("aria-valuenow")) - expectedOverlap(SCROLLS, 0))).toBeLessThanOrEqual(0);
  // The upload uses the copies too.
  const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST");
  await page.getByTestId("stitch-dialog").getByRole("button", { name: "Use this" }).click();
  expect((await saved).status()).toBe(201);
  await expect(page.getByTestId("stitched-chip")).toContainText(`Stitched · ${files.length}`, { timeout: 30_000 });
}

/** A screen with no build shot (earlier tests saved one): import the sample again as a fresh project. */
async function freshStep(page: Page) {
  slug = await importSample(page, `E2E stitch temp ${Date.now()}`);
  await rememberName(page);
  await page.goto(stepUrl());
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();
}

test("dropped files that become unreadable after the drop still stitch", async ({ page }) => {
  const log = watch(page);
  await rememberName(page);
  await page.goto(stepUrl());
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();
  const files = await shots("png", SCROLLS);
  await fireTemporary(page, "drop", files);
  await expectStitchesFrom(page, files);
  expect(log.filter((l) => /NotFound|could not be found/i.test(l)), log.join("\n")).toEqual([]);
});

test("pasted files that become unreadable after the paste still stitch (tray open, one paste per screenshot)", async ({ page }) => {
  const log = watch(page);
  await freshStep(page);
  const files = await shots("png", SCROLLS);
  await page.getByTestId("build-drop-zone").getByRole("button", { name: "Stitch screenshots" }).click();
  await expect(page.getByTestId("stitch-tray")).toBeVisible();
  for (const f of files) await fireTemporary(page, "paste", [f]);
  await expectStitchesFrom(page, files);
  expect(log.filter((l) => /NotFound|could not be found/i.test(l)), log.join("\n")).toEqual([]);
});

for (const kind of ["paste", "drop"] as const) {
  test(`one ${kind === "paste" ? "pasted" : "dropped"} build shot that becomes unreadable after the event is still uploaded`, async ({ page }) => {
    const log = watch(page);
    await freshStep(page);
    const [one] = await shots("png", [0]);
    const saved = page.waitForResponse((r) => r.url().endsWith(`/s/${LONG}/build-shots`) && r.request().method() === "POST");
    await fireTemporary(page, kind, [one!]);
    expect((await saved).status(), log.join("\n")).toBe(201);
    await expect(page.getByRole("img", { name: "Build shot" })).toBeVisible({ timeout: 30_000 });
    expect(log.filter((l) => /NotFound|could not be found/i.test(l)), log.join("\n")).toEqual([]);
  });
}

test("a file that cannot be read when it is added is named; the others still go in", async ({ page }) => {
  await freshStep(page);
  const [a, b] = await shots("png", SCROLLS);
  const bad: Sent = { ...a!, name: "Simulator Screenshot - iPhone 17 - 2026-12-11 at 10.15.23.png", broken: true };
  await fireTemporary(page, "drop", [bad, b!]);
  await expect(page.getByText(/Couldn't read Simulator Screenshot - iPhone 17 - 2026-12-11 at 10\.15\.23\.png/).first()).toBeVisible();
  const tray = page.getByTestId("stitch-tray");
  await expect(tray.getByTestId("stitch-tray-item")).toHaveCount(1);
  await expect(tray.getByRole("img").first()).toHaveAttribute("alt", `Screenshot 1: ${b!.name}`);
  // One screenshot is not enough to stitch yet.
  await expect(tray.getByRole("button", { name: "Stitch (1)" })).toBeDisabled();
});

test("a single unreadable file is named and nothing is uploaded", async ({ page }) => {
  await freshStep(page);
  const [a] = await shots("png", [0]);
  await fireTemporary(page, "paste", [{ ...a!, name: "gone.png", broken: true }]);
  await expect(page.getByText(/Couldn't read gone\.png/).first()).toBeVisible();
  await expect(page.getByTestId("build-drop-zone")).toBeVisible();
  await expect(page.getByTestId("stitch-tray")).toHaveCount(0);
});

test("the normal file picker still works", async ({ page }) => {
  await freshStep(page);
  const files = await shots("png", SCROLLS);
  await page.getByLabel("Build shot file").setInputFiles(files);
  await expectStitchesFrom(page, files);
});
