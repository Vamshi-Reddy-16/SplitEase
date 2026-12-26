const { defineConfig, devices } = require("playwright/test");

module.exports = defineConfig({
  testDir: "./tests",
  testMatch: /browser-(smoke|auth|receipt|account)\.spec\.js/,
  timeout: 30000,
  workers: 1,
  outputDir: "test-results",
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4174",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      "node scripts/fixture-ai-server.js & SKIP_DATABASE=1 TEST_MODE=1 AUTH_REQUIRED=1 VITE_AUTH_REQUIRED=1 AI_SERVICE_URL=http://127.0.0.1:8091 CORS_ORIGINS=http://127.0.0.1:4174 npm run dev",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 15000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
  ],
});
