import { expect, test } from "@playwright/test";
import { at, cleanup, NAME, passcode, rememberName, unlock, walkWizard, nameElement } from "./helpers";

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 120_000 });

/** B11: catalogue + detection in the wizard, the Features page, step chips / outlines, issue auto-link, exports. */

const CART = "101-5"; // CART: a SuperListCell-GWP instance at (24, 140, 382 × 160)
const IN_GWP = { x: 215 / 430, y: 220 / 932 };
const team = { "x-snag-passcode": passcode };
const FEATURE = `E2E Start ${Date.now()}`;

let slug = "";
let feature: { id: string; key: string; version: number } | null = null;

test.beforeAll(async ({ request }) => {
  await cleanup(request);
  // A throw-away catalogue feature to map "Start Button" to; deactivated afterwards so later runs see it unmapped again.
  const res = await request.post("/api/catalogue", { headers: team, data: { name: FEATURE } });
  expect(res.ok()).toBe(true);
  feature = ((await res.json()) as { feature: { id: string; key: string; version: number } }).feature;
});

test.afterAll(async ({ request }) => {
  await cleanup(request);
  if (!feature) return;
  const list = (await (await request.get("/api/catalogue", { headers: team })).json()) as { features: { id: string; version: number }[] };
  const now = list.features.find((f) => f.id === feature!.id);
  if (now) await request.patch(`/api/catalogue/${feature.id}`, { headers: team, data: { version: now.version, active: false } });
});

test("the wizard's Features step detects features and maps an unmapped component", async ({ page }) => {
  await unlock(page);
  await walkWizard(page, `E2E features ${Date.now()}`);
  await expect(page.getByTestId("features-detected")).toContainText(/Detected \d+ features? on \d+ of 4 screens/);
  await expect(page.getByRole("list", { name: "Detected features" })).toContainText("GWP");

  const row = page.locator('[data-testid="unmapped-row"][data-name="Start Button"]');
  await expect(row).toBeVisible();
  await row.getByLabel("Map Start Button to a feature").selectOption({ label: FEATURE });
  await row.getByRole("button", { name: "Map", exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Detected features" })).toContainText(FEATURE);

  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForURL(/\/p\/[A-Za-z0-9]{12}\/s\/\d+-\d+/, { timeout: 90_000 });
  slug = /\/p\/([A-Za-z0-9]{12})\//.exec(page.url())![1]!;
});

test("Features page: detected rows, one-click status, states ticked with a name", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/features`);
  const gwp = page.locator('[data-testid="feature-row"][data-feature="gwp"]');
  await expect(gwp).toContainText("1 screen");
  await expect(page.locator(`[data-testid="feature-row"][data-feature="${feature!.key}"]`)).toContainText("1 screen");

  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/features/"));
  await gwp.getByRole("radiogroup", { name: "GWP on iOS" }).getByRole("radio", { name: "Works" }).click();
  const r = await saved;
  expect(r.status(), await r.text()).toBe(200);
  await expect(gwp.getByTestId("status-ios")).toHaveAttribute("data-status", "works");

  await gwp.getByRole("button", { name: "Show details of GWP" }).click();
  await gwp.getByRole("checkbox", { name: "GWP: Reached" }).click();
  await expect(gwp.getByTestId("states-ios")).toContainText(NAME);
  await expect(gwp.getByTestId("states-ios")).toContainText("1 / 5");

  // Saved on the server.
  await page.reload();
  await expect(page.locator('[data-testid="feature-row"][data-feature="gwp"]').getByTestId("status-ios")).toHaveAttribute("data-status", "works");
});

test("step: chips, F outlines, and a new issue inside the GWP box is linked to GWP", async ({ page }) => {
  await rememberName(page);
  await page.goto(`/p/${slug}/s/${CART}`);
  const chip = page.locator('[data-testid="feature-chip"][data-feature="gwp"]');
  await expect(chip).toHaveAttribute("data-status", "works");

  await expect(page.getByTestId("feature-layer")).toHaveCount(0);
  await page.locator('[data-canvas-target="design"]').hover();
  await page.keyboard.press("f");
  await expect(page.locator('[data-feature-box="GWP"]')).toBeVisible();
  await page.keyboard.press("f");
  await expect(page.getByTestId("feature-layer")).toHaveCount(0);

  const p = await at(page, "design", IN_GWP.x, IN_GWP.y);
  await page.mouse.click(p.x, p.y);
  const draft = page.getByRole("dialog", { name: "New comment" });
  // B17: the feature under the click is only suggested ("+ GWP?"); one click links it.
  const suggestion = draft.getByTestId("draft-feature-suggestion");
  await expect(suggestion).toContainText("GWP?");
  await expect(draft.getByTestId("issue-feature")).not.toContainText("Feature: GWP");
  await suggestion.click();
  await expect(draft.getByTestId("issue-feature")).toContainText("Feature: GWP");
  await expect(suggestion).toHaveCount(0);
  await nameElement(draft, "Gift cell");
  await draft.getByLabel("Describe the issue").fill("Gift price should be crossed out");
  await draft.getByRole("button", { name: /^Save/ }).click();

  // Works → Has issues automatically once the linked issue is saved.
  await expect(chip).toHaveAttribute("data-status", "has_issues", { timeout: 15_000 });
  await chip.click();
  const drawer = page.getByTestId("feature-drawer");
  await expect(drawer).toContainText("Gift cell");
  await expect(drawer.getByRole("link", { name: "Open in Features" })).toHaveAttribute("href", `/p/${slug}/features#feature-gwp`);
});

test("?feature= turns outlines on; exports carry the feature", async ({ page, request }) => {
  await page.goto(`/p/${slug}/s/${CART}?feature=gwp`);
  await expect(page.locator('[data-feature-box="GWP"]')).toBeVisible();

  const csv = await (await request.get(`/api/p/${slug}/export.csv`)).text();
  expect(csv).toContain("feature-gwp");
  const md = await (await request.get(`/api/p/${slug}/features.md`)).text();
  expect(md).toContain("<!-- snag-features@1 -->");
  expect(md).toMatch(/### GWP\n- \*\*Status:\*\* iOS Has issues/);
  const json = (await (await request.get(`/api/p/${slug}/export.json`)).json()) as { issues: { feature: { key: string } | null }[] };
  expect(json.issues.some((i) => i.feature?.key === "gwp")).toBe(true);
});
