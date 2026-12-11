import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { Platform } from "@shared/constants";

export const FIXTURE = path.join(__dirname, "fixtures", "sample.snagpkg.zip");
export const PACKAGE_ID = "pkg_sample0001";
export const passcode = process.env.TEAM_PASSCODE ?? "";

type Ref = { id: string; slug: string; name: string };
export type Lookup = { importing: Ref | null; ready: Ref | null };

export async function lookup(request: APIRequestContext): Promise<Lookup> {
  const res = await request.get(`/api/projects/lookup?packageId=${PACKAGE_ID}`, { headers: { "x-snag-passcode": passcode } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as Lookup;
}

export async function deleteProject(request: APIRequestContext, p: Ref) {
  const res = await request.delete(`/api/projects/${p.id}`, { headers: { "x-snag-passcode": passcode }, data: { confirmName: p.name } });
  expect(res.ok()).toBe(true);
}

/** Remove every project made from the sample package (so a leftover unfinished import can't be resumed by accident). */
export async function cleanup(request: APIRequestContext) {
  for (let i = 0; i < 20; i++) {
    const l = await lookup(request);
    const p = l.importing ?? l.ready;
    if (!p) return;
    await deleteProject(request, p);
  }
}

export async function unlock(page: Page) {
  await page.goto("/");
  // A fill before hydration (cold dev server, WebKit) is lost and leaves Unlock disabled, and React ignores a refill of the same
  // value: clear, then fill again until the button is enabled.
  await expect(async () => {
    await page.getByLabel("Team passcode").fill("");
    await page.getByLabel("Team passcode").fill(passcode);
    await expect(page.getByRole("button", { name: "Unlock" })).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
}

/**
 * Package → Summary → Phone/full (Full length only) → Pairs → Screens; returns at the Screens step.
 * `platforms`: the project's platforms (Summary step). Most specs check one build (iOS); platforms.spec uses both.
 */
export async function walkWizard(page: Page, name: string, platforms: readonly Platform[] = ["ios"], fixture = FIXTURE) {
  await page.goto("/import");
  await page.getByLabel("Package file", { exact: true }).setInputFiles(fixture);
  await expect(page.getByRole("heading", { name: "Check the package" })).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveValue("Sample app — App Design");
  await page.getByLabel("Project name").fill(name);
  // Both platforms are on by default (SPEC §5).
  await expect(page.getByRole("checkbox", { name: "iOS" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Android" })).toBeChecked();
  if (!platforms.includes("android")) await page.getByRole("checkbox", { name: "Android" }).click();
  if (!platforms.includes("ios")) await page.getByRole("checkbox", { name: "iOS" }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Phone vs full length — step 1 of 2" })).toBeVisible();
  await page.getByRole("radio", { name: /Full length only/ }).click();
  await expect(page.getByRole("radio", { name: /Full length only/ })).toContainText("Imports 1 full-length screen · leaves out 1 phone view");
  await expect(page.getByRole("list", { name: "Detected pairs" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Identical copies" })).toContainText("Identical copies — first one kept");
  await expect(page.locator('[data-fate="left-out"]').first()).toContainText("Left out");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Phone vs full length — step 2 of 2" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: /Keep for/ }).getByRole("radio", { name: "Full", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("radiogroup", { name: "Duplicates to keep" }).getByRole("radio", { name: "Keep first" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Choose screens" })).toBeVisible();
  // 6 screens − phone PDP − second CART duplicate.
  await expect(page.getByText("Importing 4 screens")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  // B11: what the catalogue finds on the chosen screens (skippable).
  await expect(page.getByRole("heading", { name: "Features on these screens" })).toBeVisible();
  await expect(page.getByTestId("features-detected")).toBeVisible({ timeout: 20_000 });
}

/** Screen keys of the sample after "Full length only" + "Keep first", in project order. */
export const SAMPLE_KEYS = ["101-1", "101-2", "101-4", "101-5"] as const;

/** Imports the sample through the wizard; returns the new project's slug (page ends on its first step). */
export async function importSample(page: Page, name: string, platforms: readonly Platform[] = ["ios"], fixture = FIXTURE): Promise<string> {
  await unlock(page);
  await walkWizard(page, name, platforms, fixture);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForURL(/\/p\/[A-Za-z0-9]{12}\/s\/\d+-\d+/, { timeout: 90_000 });
  return /\/p\/([A-Za-z0-9]{12})\//.exec(page.url())![1]!;
}

export const NAME = "E2E Reviewer";
export const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 3100}`;

/** Remember the reviewer's name in this browser context (skips the name gate). */
export async function rememberName(page: Page, name = NAME) {
  await page.context().addCookies([{ name: "snag_name", value: encodeURIComponent(name), domain: "localhost", path: "/" }]);
  await page.addInitScript((n) => window.localStorage.setItem("snag:name", n), name);
}

/** Adds a pin issue on the design through the API (as a browser link holder). */
export async function createIssue(
  page: Page,
  slug: string,
  screenKey: string,
  elementName: string,
  body: string,
  severity: "P1" | "P2" | "P3",
  platform?: Platform,
) {
  const res = await page.request.post(`/api/p/${slug}/issues`, {
    headers: { origin: ORIGIN },
    data: { screenKey, target: "design", shape: "pin", x: 0.5, y: 0.5, elementName, body, severity, platform },
  });
  expect(res.status()).toBe(201);
}

/** B17 comment form: types an element name through the element chip's "Custom…" (Enter commits it). */
export async function nameElement(draft: Locator, name: string) {
  await draft.getByRole("button", { name: "Custom…" }).click();
  const input = draft.getByLabel("Element name");
  await input.fill(name);
  await input.press("Enter");
  await expect(draft.getByTestId("draft-element-name")).toContainText(name);
}

/** Marks a screen reviewed through the API (on `platform`; needed when the project checks both). */
export async function review(page: Page, slug: string, screenKey: string, platform?: Platform) {
  const res = await page.request.post(`/api/p/${slug}/s/${screenKey}/reviewed`, { headers: { origin: ORIGIN }, data: { reviewed: true, platform } });
  expect(res.ok()).toBe(true);
}

/** Client point at a normalised position on the design or build image. */
export async function at(page: Page, target: "design" | "build", nx: number, ny: number) {
  const box = await page.locator(`[data-canvas-target="${target}"]`).boundingBox();
  if (!box) throw new Error(`${target} image not visible`);
  return { x: box.x + nx * box.width, y: box.y + ny * box.height };
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

/** Pastes a PNG of the given size and colour (default grey) into the page (like ⌘V of a screenshot). */
export async function pasteImage(page: Page, width: number, height: number, fill = "#b0b0b0") {
  await page.evaluate(
    async ({ width, height, fill }) => {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    { width, height, fill },
  );
}

/** Clicks a download link by test id; returns the file name and its text. */
export async function download(page: Page, testId: string) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { name: dl.suggestedFilename(), text: await readFile(await dl.path(), "utf8") };
}

/**
 * Opens a project dashboard and waits until it has hydrated (its journey card fetches `/journey` on mount): a click
 * right after the server render can be lost while React hydrates the page.
 */
export async function gotoDashboard(page: Page, url: string) {
  const mounted = page.waitForResponse((r) => /\/api\/p\/[^/]+\/journey$/.test(new URL(r.url()).pathname));
  await page.goto(url);
  await mounted;
}

/** Waits until the step view shows this screen (the URL changes a moment before the screen renders). */
export async function onScreen(page: Page, key: string) {
  await expect(page.locator(`[data-screen-key="${key}"]`).first()).toBeAttached();
}
