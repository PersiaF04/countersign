// Placeholder for the mirror project (#580); usable-path replaces it.
import { expect, test } from "@playwright/test";

import { FAKE_N8N_URL } from "../support/mirror";

test("fake n8n answers /healthz", async ({ request }) => {
  expect((await request.get(`${FAKE_N8N_URL}/healthz`)).status()).toBe(200);
});

test("mirror app serves /product", async ({ page }) => {
  expect((await page.goto("/product"))?.status()).toBe(200);
});
