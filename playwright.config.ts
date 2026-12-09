import { defineConfig, devices } from "@playwright/test";
import { AUTH_FILE, E2E_DATABASE_URL, E2E_PORT } from "./tests/e2e/env";

/**
 * End-to-end tests for the study flow (tests/e2e). They run the real app against a disposable
 * database (E2E_DATABASE_URL, seeded by tests/e2e/global-setup.ts) with no external services:
 * no AI key, no transcript provider, and a stand-in for the YouTube IFrame API (fake-youtube.ts).
 * Chat answers are stubbed at the network layer; the chat server logic has integration tests.
 *
 *   npx playwright install chromium   # once
 *   npm run test:e2e                  # starts `next dev` on port 3100
 *   E2E_PROD=1 npm run test:e2e       # production build + `next start` instead
 */
const PORT = E2E_PORT;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // one shared, seeded database
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    trace: "off",
    screenshot: "only-on-failure",
    locale: "fa-IR",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      testMatch: /(auth|study|status|ai-providers)\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: AUTH_FILE },
    },
    {
      name: "mobile",
      testMatch: /mobile\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], storageState: AUTH_FILE },
    },
  ],
  webServer: {
    command: process.env.E2E_PROD ? `npm run build && npx next start -p ${PORT}` : `npx next dev -p ${PORT}`,
    url: `${BASE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-000000",
      AUTH_URL: BASE_URL,
      QUEUE_DRIVER: "inline",
      // No external services: empty keys override anything in .env.
      AI_API_KEY: "",
      AI_KEYS_SECRET: "",
      SUPADATA_API_KEY: "",
      YOUTUBE_API_KEY: "",
      TRANSCRIPT_PROVIDER: "none",
      ALLOW_REGISTRATION: "false",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
