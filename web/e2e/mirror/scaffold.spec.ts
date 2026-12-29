// Placeholder for the mirror project (#580); usable-path replaces it.
import { expect, test } from "@playwright/test";

import { FAKE_N8N_URL, openLarkhallSignOff, signInAs, withFreshRef } from "../support/mirror";

test("fake n8n answers /healthz", async ({ request }) => {
  expect((await request.get(`${FAKE_N8N_URL}/healthz`)).status()).toBe(200);
});

test("mirror app serves /product", async ({ page }) => {
  expect((await page.goto("/product"))?.status()).toBe(200);
});

test("withFreshRef keeps the Larkhall send button enabled", async ({ page, context }) => {
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  expect(await withFreshRef(page)).toMatch(/^[a-z0-9]+-[0-9a-f]{6}$/);
  await expect(page.locator("#sign-off").getByRole("button", { name: /^Countersign and send to/ }).first()).toBeEnabled();
});
