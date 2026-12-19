import { defineConfig, devices } from "@playwright/test";

// Runs the screen tests in the WebKit and Firefox engines against the same production build.
// These are Playwright's engine builds, not Safari or Firefox as shipped to users.
const appPort = 3020;
const port = 3021;
const reuseExistingServer = !(process.env.CI || process.env.MINIGAMES_E2E_FIXTURES === "1");

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["line"]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: `node node_modules/next/dist/bin/next start -p ${appPort}`,
      url: `http://localhost:${appPort}`,
      env: { NETLIFY_WRITER_TEST_ADMIN_URL: "" },
      reuseExistingServer,
      timeout: 120_000,
    },
    {
      command: "node e2e/support/plain-http-proxy.mjs",
      url: `http://localhost:${port}`,
      env: { E2E_APP_PORT: String(appPort), E2E_PROXY_PORT: String(port) },
      reuseExistingServer,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
});
