import { expect, test } from "@playwright/test";

test("home page renders for a non-team visitor", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(page.getByRole("heading", { name: "Ask your team for a project link" })).toBeVisible();
  await expect(page.getByLabel("Team passcode")).toBeVisible();
  await expect(page.getByRole("link", { name: "New project" })).toHaveCount(0);
});

test("unlock with the team passcode shows the project list", async ({ page }) => {
  const passcode = process.env.TEAM_PASSCODE;
  test.skip(!passcode, "TEAM_PASSCODE is not set");

  await page.goto("/");
  await page.getByLabel("Team passcode").fill(passcode!);
  await page.getByRole("button", { name: "Unlock" }).click();

  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New project" })).toBeVisible();

  const health = await page.request.get("/api/health");
  expect(await health.json()).toEqual({ ok: true, db: true, storage: true });

  await page.getByRole("button", { name: "Lock" }).click();
  await expect(page.getByRole("heading", { name: "Ask your team for a project link" })).toBeVisible();
});

test("display name is asked once and remembered", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Set your name" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("A");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("alert")).toContainText("at least 2");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Anna Tester");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("button", { name: "Anna Tester" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Anna Tester" })).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "snag_name")?.value).toBe("Anna%20Tester");
});

test("unknown project link shows Project not found", async ({ page }) => {
  const response = await page.goto("/p/abcdefghijkm");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Project not found" })).toBeVisible();
});
