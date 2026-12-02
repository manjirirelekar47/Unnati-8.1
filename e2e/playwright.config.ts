import { defineConfig, devices } from "@playwright/test";

const localChannel = process.env.CI || process.env.PLAYWRIGHT_BUNDLED ? undefined : "chrome";

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "on-first-retry",
  },
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : {
        command: "npm run dev -- --webpack --port 3000",
        cwd: "../frontend",
        url: "http://localhost:3000/costing",
        reuseExistingServer: !process.env.CI,
        timeout: 90_000,
        env: {
          NEXT_PUBLIC_MOCK_MODE: "true",
          NEXT_PUBLIC_API_URL: "http://localhost:8000",
        },
      },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: localChannel },
    },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 5"], channel: localChannel },
    },
  ],
});
