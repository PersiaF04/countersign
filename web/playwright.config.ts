import { defineConfig, devices } from "@playwright/test";

import { FAKE_N8N_PORT, FAKE_N8N_SECRET, FAKE_N8N_URL, MIRROR_PORT, MIRROR_URL, mirrorEnv } from "./e2e/support/mirror";

// Smoke tests against the production build (`next start`). Chromium only, one worker.
// The 'mirror' project runs e2e/mirror/** on a second server with auth on, sending to a fake n8n (#580).
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", testIgnore: "mirror/**", use: { ...devices["Desktop Chrome"] } },
    { name: "mirror", testMatch: "mirror/**", use: { ...devices["Desktop Chrome"], baseURL: MIRROR_URL } },
  ],
  webServer: [
    {
      command: `npx next start -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}/product`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "node e2e/support/fakeN8n.mjs",
      url: `${FAKE_N8N_URL}/healthz`,
      env: { FAKE_N8N_PORT: String(FAKE_N8N_PORT), FAKE_N8N_SECRET },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `npx next start -p ${MIRROR_PORT}`,
      url: `${MIRROR_URL}/product`,
      env: mirrorEnv,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
