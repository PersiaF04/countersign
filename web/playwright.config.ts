import { defineConfig, devices } from "@playwright/test";

// Smoke tests against the production build (`next start`). Chromium only, one worker. Webhooks go to the
// test-only capture server (test/webhookCapture.mjs); model and KV credentials are cleared.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const WEBHOOK_PORT = Number(process.env.WEBHOOK_PORT ?? 4100);
const CAPTURE = `http://127.0.0.1:${WEBHOOK_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node test/webhookCapture.mjs",
      url: `${CAPTURE}/__health`,
      env: { WEBHOOK_PORT: String(WEBHOOK_PORT) },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}/product`,
      env: {
        N8N_DECISION_WEBHOOK: `${CAPTURE}/decisions`,
        N8N_HOLD_WEBHOOK: `${CAPTURE}/hold`,
        ANTHROPIC_API_KEY: "",
        ELEVENLABS_API_KEY: "",
        KV_REST_API_URL: "",
        KV_REST_API_TOKEN: "",
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
