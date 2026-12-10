import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { claudeExportSchema } from "../shared/claude-export-schema";
import { cleanup, createIssue, importSample, ORIGIN, passcode, rememberName, review, SAMPLE_KEYS } from "./helpers";

/** B12: duplicates, Export for Claude (ZIP + live link + cards) and Paste from Claude (SPEC §9.2, §9). */

test.skip(!passcode, "TEAM_PASSCODE is not set");
test.describe.configure({ mode: "serial", timeout: 180_000 });

const [, WELCOME, , CART] = SAMPLE_KEYS;

let slug = "";
const dashboardUrl = () => `/p/${slug}/dashboard`;
const tile = (page: Page, id: string) => page.getByTestId(`tile-${id}`);

test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("set up: three issues, first pass done", async ({ page }) => {
  slug = await importSample(page, `E2E claude ${Date.now()}`);
  await rememberName(page);
  await createIssue(page, slug, WELCOME, "Header", "Header is the wrong colour", "P1");
  await createIssue(page, slug, WELCOME, "Title", "Title colour is off", "P1");
  await createIssue(page, slug, CART, "Checkout", 'Button says "Pay", design says "Buy now"', "P2");
  for (const key of SAMPLE_KEYS) await review(page, slug, key);
});

test("mark a duplicate in the thread: it nests under the original and Open drops by 1", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 3");

  await page.goto(`/p/${slug}/s/${WELCOME}?issue=2`);
  const control = page.getByTestId("duplicate-control");
  await control.getByLabel("Mark as duplicate of #").fill("1");
  await Promise.all([page.waitForResponse((r) => r.url().endsWith("/issues/2") && r.request().method() === "PATCH" && r.ok()), control.getByRole("button", { name: "Mark" }).click()]);
  await expect(control).toContainText("Duplicate of");

  await page.goto(dashboardUrl());
  await expect(tile(page, "open")).toHaveAttribute("aria-label", "Open: 2");
  const toggle = page.getByRole("button", { name: /1 duplicate of #1 \(not counted\)/ });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.getByText("· Duplicate of #1")).toBeVisible();

  // The original lists it; the CSV leaves it out; the report shows it.
  const csv = await (await page.request.get(`/api/p/${slug}/export.csv?status=all`)).text();
  expect(csv).not.toContain(`snag-${slug}-2,`);
  const md = await (await page.request.get(`/api/p/${slug}/export.md?status=all`)).text();
  expect(md).toContain("- **Duplicate of:** SNAG-1");
  expect(md).toContain("- **Duplicates:** SNAG-2");
});

test("Export for Claude: estimate, presets, ZIP with data.json and issue cards", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  await page.getByTestId("export-claude-header").click();
  const dialog = page.getByRole("dialog", { name: "Export for Claude" });
  const estimate = dialog.getByTestId("claude-estimate");
  await expect(estimate).toContainText(/≈ [\d,]+ tokens · 3 issue cards · 0 screens/);

  await dialog.getByRole("radio", { name: /Triage \(compact\)/ }).click();
  await expect(dialog.getByRole("radio", { name: /Triage \(compact\)/ })).toHaveAttribute("aria-checked", "true");
  await expect(estimate).toContainText("3 issues in scope");
  await dialog.getByRole("radio", { name: /Full archive/ }).click();
  await expect(estimate).toContainText(/· [1-9]\d* screens? ·/);
  await dialog.getByRole("radio", { name: /Round report/ }).click();
  await expect(estimate).toContainText("· 0 screens ·");

  const [dl] = await Promise.all([page.waitForEvent("download"), dialog.getByTestId("claude-download").click()]);
  expect(dl.suggestedFilename()).toMatch(/^snagboard-e2e-claude-\d+-\d{8}-\d{4}\.zip$/);
  const zip = await JSZip.loadAsync(await readFile(await dl.path()), { checkCRC32: true });
  const names = Object.keys(zip.files);
  expect(names.slice(0, 6)).toEqual(["README.md", "overview.md", "issues.md", "tasks.md", "activity.md", "data.json"]);
  expect(names.filter((n) => n.startsWith("images/issues/")).sort()).toEqual(["images/issues/SNAG-1.png", "images/issues/SNAG-2.png", "images/issues/SNAG-3.png"]);
  expect(names.some((n) => n.startsWith("images/screens/"))).toBe(false);

  const data = claudeExportSchema.parse(JSON.parse(await zip.file("data.json")!.async("string")));
  expect(data.issues.find((i) => i.number === 2)).toMatchObject({ duplicateOf: 1, card: "images/issues/SNAG-2.png" });
  expect(data.stats.counts.open).toBe(2);
  const issuesMd = await zip.file("issues.md")!.async("string");
  expect(issuesMd).toMatch(/#### SNAG-1 · P1 · Header — [^\n]*\n- \*\*Card:\*\* images\/issues\/SNAG-1\.png/);
  const activity = await zip.file("activity.md")!.async("string");
  expect(activity).toContain("SNAG-2 · marked duplicate of SNAG-1");

  const png = await zip.file("images/issues/SNAG-1.png")!.async("uint8array");
  expect([...png.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
});

test("live link and card URL answer", async ({ request }) => {
  const md = await request.get(`/p/${slug}/claude.md`);
  expect(md.status()).toBe(200);
  expect(md.headers()["cache-control"]).toBe("public, max-age=60");
  const text = await md.text();
  expect(text).toContain("<!-- snag-claude-export@1 -->");
  expect(text).toContain(`- **Card:** ${ORIGIN}/api/p/${slug}/issues/1/card.png`);
  expect(text).not.toMatch(/compare\.png|images\/screens\//);

  const json = await request.get(`/api/p/${slug}/claude.json`);
  expect(claudeExportSchema.parse(await json.json()).scope.mode).toBe("live");

  const card = await request.get(`/api/p/${slug}/issues/1/card.png`);
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("image/png");
  const etag = card.headers()["etag"]!;
  expect((await request.get(`/api/p/${slug}/issues/1/card.png`, { headers: { "if-none-match": etag } })).status()).toBe(304);
});

test("Paste from Claude: needs team before unlock, apply, then undo the batch", async ({ page }) => {
  await rememberName(page);
  await page.goto(dashboardUrl());
  const answer = [
    "# Triage",
    "SNAG-3 should be P1.",
    "```json",
    JSON.stringify(
      {
        format: "snag-changes@1",
        project: slug,
        note: "E2E triage",
        changes: [
          { issue: 3, set: { severity: "P1" } },
          { new: { screenKey: CART, target: "design", shape: "pin", x: 0.3, y: 0.3, elementName: "Total", body: "Total is bold in the build.", severity: "P3" } },
        ],
      },
      null,
      2,
    ),
    "```",
  ].join("\n");

  await page.getByRole("button", { name: "Paste from Claude", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Paste from Claude" });
  await dialog.getByLabel("Pasted text").fill(answer);
  await expect(dialog.getByTestId("paste-format")).toContainText("snag-changes@1");
  await dialog.getByRole("button", { name: "Check" }).click();
  await expect(dialog.getByRole("table", { name: "Changes preview" })).toBeVisible();
  await expect(dialog.getByTestId("change-team")).toHaveCount(1);
  await expect(dialog.getByTestId("change-team")).toContainText("Needs team");
  await expect(dialog.getByTestId("change-ok")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Apply 1 row" })).toBeEnabled();

  await dialog.getByLabel("Team passcode").fill(passcode);
  await dialog.getByRole("button", { name: "Unlock" }).click();
  await expect(dialog.getByTestId("change-ok")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Apply 2 rows" }).click();
  await expect(dialog.getByTestId("changes-applied")).toContainText("Applied 1 change and 1 new suggestion");

  const issue3 = async () => ((await (await page.request.get(`/api/p/${slug}/issues/3`)).json()) as { issue: { severity: string } }).issue;
  expect((await issue3()).severity).toBe("P1");
  const live = await (await page.request.get(`/p/${slug}/claude.md`)).text();
  expect(live).toContain('via Claude ("E2E triage")');

  await Promise.all([page.waitForResponse((r) => r.url().endsWith("/changes/undo") && r.ok()), dialog.getByTestId("changes-applied").getByRole("button", { name: "Undo" }).click()]);
  await expect(dialog).toBeHidden();
  expect((await issue3()).severity).toBe("P2");
});

test("write API: changes need the passcode; new suggestions don't", async ({ request }) => {
  const body = { format: "snag-changes@1", project: slug, changes: [{ issue: 1, set: { assignee: "Anna" } }] };
  const preview = await request.post(`/api/p/${slug}/changes?dryRun=1`, { data: body, headers: { "x-snag-passcode": passcode } });
  expect(preview.status()).toBe(200);
  const { rows, versions } = (await preview.json()) as { rows: { id: string }[]; versions: Record<string, number> };
  expect(rows.map((r) => r.id)).toEqual(["0:assignee"]);
  // A browser without the team cookie can't change an existing issue.
  expect((await request.post(`/api/p/${slug}/changes`, { data: body, headers: { origin: ORIGIN, cookie: "snag_name=Guest" } })).status()).toBe(403);
  const applied = await request.post(`/api/p/${slug}/changes`, { data: { ...body, versions }, headers: { "x-snag-passcode": passcode } });
  expect(applied.status()).toBe(201);
  const { batch } = (await applied.json()) as { batch: string };
  expect((await request.post(`/api/p/${slug}/changes/undo`, { data: { batch }, headers: { "x-snag-passcode": passcode } })).status()).toBe(200);
});
