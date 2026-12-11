import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/db-guard";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

// e2e writes projects, issues and files: only ever to a local test database, never to DATABASE_URL (it can be production).
const e2eDb = testDatabaseUrl(process.env, process.env.TEST_E2E_DATABASE_URL ? "TEST_E2E_DATABASE_URL" : "TEST_DATABASE_URL");
if (!e2eDb) throw new Error("Refusing to run e2e: set TEST_DATABASE_URL (local Postgres; see scripts/local-db.sh). e2e never uses DATABASE_URL.");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "off",
    // First-visit tips are seen already, so they don't cover the step in every spec (controls.spec tests them).
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: "snag:tour", value: "done" }] }] },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    // B18.2: Safari's image / canvas pipeline differs from Chromium's; only the stitch specs for formats and temporary files run there.
    { name: "webkit", testMatch: /stitch-(formats|temp-files)\.spec\.ts/, use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `${baseURL}/api/health`,
    // Never reuse a server that may have been started with another DATABASE_URL.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: e2eDb,
      // e2e never touches R2: files go to a local folder served by /api/storage (SPEC §3).
      STORAGE_DRIVER: "local",
      STORAGE_LOCAL_URL: `${baseURL}/api/storage`,
      // Cloud sessions route outbound HTTPS through a proxy; Node's fetch needs this to use it.
      ...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } : {}),
    },
  },
});
