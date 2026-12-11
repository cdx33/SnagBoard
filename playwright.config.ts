import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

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
    // B18.2: Safari's image / canvas pipeline differs from Chromium's; only the stitch format spec runs there.
    { name: "webkit", testMatch: /stitch-formats\.spec\.ts/, use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      // e2e never touches R2: files go to a local folder served by /api/storage (SPEC §3).
      STORAGE_DRIVER: "local",
      STORAGE_LOCAL_URL: `${baseURL}/api/storage`,
      // Cloud sessions route outbound HTTPS through a proxy; Node's fetch needs this to use it.
      ...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } : {}),
    },
  },
});
