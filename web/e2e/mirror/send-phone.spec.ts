// First usable path on the mirror at 390x844 (#580): a signed-in reviewer opens the sample firm, countersigns
// the Larkhall draft as written and it goes to the test chat through the fake n8n, once.
import { expect, test } from "@playwright/test";

import { LARKHALL, PHONE_VIEWPORT, TEST_CHAT_ID, fakeCalls, resetFakeCalls, signInAs } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT, hasTouch: true });

test("reviewer countersigns the Larkhall draft on a phone and it is sent by Telegram once", async ({ page, context, request }, info) => {
  // signInAs marks the cookie secure, which Chromium rejects for the plain-http mirror; drop the flag there.
  const addCookies = context.addCookies.bind(context);
  context.addCookies = (cookies) => addCookies(cookies.map((c) => (c.url?.startsWith("http:") ? { ...c, secure: false } : c)));
  await signInAs(context, "reviewer");
  await resetFakeCalls(request);

  await page.goto("/");
  await page.getByRole("link", { name: "Try the sample firm" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/desk/);

  await page.locator('a[href="/cases/larkhall-deal-check"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/cases\/larkhall-deal-check/);

  const send = page.getByRole("button", { name: /^Countersign and send to / }).filter({ visible: true }).first();
  await expect(send).toBeEnabled({ timeout: 30_000 });
  await send.click();

  const result = page.getByText(/Countersigned by .* · Sent by Telegram/).filter({ visible: true }).first();
  await expect(result).toBeVisible({ timeout: 30_000 });
  await result.scrollIntoViewIfNeeded();
  await info.attach("result-line-390", { body: await page.screenshot(), contentType: "image/png" });

  await expect.poll(async () => (await fakeCalls(request)).length, { timeout: 15_000 }).toBe(1);
  const calls = await fakeCalls(request);
  expect(calls).toHaveLength(1);
  expect(calls[0].chat_id).toBe(TEST_CHAT_ID);
  expect(calls[0].client_id).toBe(LARKHALL);
});
