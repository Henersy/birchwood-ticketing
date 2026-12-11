import { defineConfig, devices } from "@playwright/test";

// Checks the public GitHub Pages demo build (npm run build:demo) on its own: no server, fictional data only.
export default defineConfig({
  testDir: "./e2e-demo",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.DEMO_BASE_URL ?? "http://localhost:4173/birchwood-ticketing/", trace: "off" },
  // With DEMO_BASE_URL set, test that host as it is (e.g. a static server that behaves like GitHub Pages).
  ...(process.env.DEMO_BASE_URL ? {} : { webServer: { command: "npx vite preview --mode demo --port 4173 --strictPort", url: "http://localhost:4173/birchwood-ticketing/", reuseExistingServer: false } }),
  projects: [
    { name: "demo-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "demo-mobile", use: { ...devices["Pixel 7"] } },
  ],
});
