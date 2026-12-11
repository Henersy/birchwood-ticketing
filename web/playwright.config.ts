import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the real ASP.NET Core API + SQL Server in Development mode (fictional accounts).
// Start the API first (see docs/testing/e2e.md); the API serves the built web app from wwwroot.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // Cross-browser runs allow one retry; every retry is reported as "flaky" in the results, never hidden.
  retries: process.env.E2E_BROWSERS ? 1 : 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e-results.json" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5114",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /restart\.spec/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, hasTouch: true }, testMatch: /layout\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /layout\.spec/ },
    // Cross-browser runs (E2E_BROWSERS=1): the same desktop suite in Firefox, WebKit (Safari engine) and Microsoft Edge.
    ...(process.env.E2E_BROWSERS ? [
      { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } }, testIgnore: /restart\.spec|layout\.spec/ },
      { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } }, testIgnore: /restart\.spec|layout\.spec/ },
      { name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge", viewport: { width: 1440, height: 900 } }, testIgnore: /restart\.spec|layout\.spec/ },
    ] : []),
    // Only after the API has been restarted: E2E_AFTER_RESTART=1 npx playwright test --project=after-restart
    ...(process.env.E2E_AFTER_RESTART ? [{ name: "after-restart", use: { ...devices["Desktop Chrome"] }, testMatch: /restart\.spec/ }] : []),
  ],
});
