import path from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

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
  await page.getByLabel("Team passcode").fill(passcode);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
}

/** Package → Summary → Phone/full (Full length only) → Pairs → Screens; returns at the Screens step. */
export async function walkWizard(page: Page, name: string) {
  await page.goto("/import");
  await page.getByLabel("Package file", { exact: true }).setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: "Check the package" })).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveValue("Sample app — App Design");
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Phone vs full length — step 1 of 2" })).toBeVisible();
  await page.getByRole("radio", { name: /Full length only/ }).click();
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
}

/** Screen keys of the sample after "Full length only" + "Keep first", in project order. */
export const SAMPLE_KEYS = ["101-1", "101-2", "101-4", "101-5"] as const;

/** Imports the sample through the wizard; returns the new project's slug (page ends on its first step). */
export async function importSample(page: Page, name: string): Promise<string> {
  await unlock(page);
  await walkWizard(page, name);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForURL(/\/p\/[A-Za-z0-9]{12}\/s\/\d+-\d+/, { timeout: 90_000 });
  return /\/p\/([A-Za-z0-9]{12})\//.exec(page.url())![1]!;
}
