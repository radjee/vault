import { defineConfig, devices } from "@playwright/test";

// BASE_URL lets the same tests run against a deployed copy (preview or production).
const baseURL = process.env.BASE_URL || "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: "node scripts/serve.mjs", url: baseURL, env: { PORT: "4174" }, reuseExistingServer: !process.env.CI },
});
