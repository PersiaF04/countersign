// #580 usable path on a phone: a signed-in reviewer countersigns the Larkhall deal check and it goes to the test chat only.
import { expect, test } from "@playwright/test";

import { PHONE_VIEWPORT, TEST_CHAT_ID, fakeCalls, openLarkhallSignOff, resetFakeCalls, signInAs, uniqueRef } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("reviewer countersigns Larkhall on a phone and it is sent to the test chat only", async ({ page, context, request }, testInfo) => {
  await resetFakeCalls(request);
  // signInAs sets a Secure cookie for the http mirror URL, which Chromium rejects; drop Secure on http only.
  const addCookies = context.addCookies.bind(context);
  context.addCookies = (cookies) => addCookies(cookies.map((c) => (c.url?.startsWith("http:") ? { ...c, secure: false } : c)));
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  await page.waitForLoadState("networkidle");

  // The Bluebell catch gates sign-off until it is dealt with; a retry finds it already dealt with in the log.
  const dealt = page.getByRole("button", { name: "Mark as dealt with" });
  if (await dealt.isVisible()) {
    await dealt.click();
    await expect(page.getByText(/^Dealt with: /).first()).toBeVisible({ timeout: 15_000 });
  }

  const signOff = page.locator("#sign-off");
  await signOff.getByRole("button", { name: "Draft reply" }).click();
  const draft = signOff.getByRole("textbox", { name: "Draft reply to Maya" });
  await expect(draft).toBeVisible({ timeout: 15_000 });
  await expect(draft).not.toHaveAttribute("readonly", { timeout: 30_000 });
  // One send per signed text per server process, so a fresh ref keeps this run's send its own.
  await draft.fill(`${await draft.inputValue()} Ref ${uniqueRef()}.`);
  await signOff.getByRole("button", { name: "Re-check my edit" }).click();

  const send = page.getByRole("button", { name: /^Countersign and send to Maya: / });
  await expect(send).toBeVisible({ timeout: 15_000 });
  await send.click();

  const result = signOff.getByText(/^Countersigned by .+ · Sent by Telegram$/);
  await expect(result).toBeVisible({ timeout: 20_000 });
  await result.scrollIntoViewIfNeeded();
  await testInfo.attach("result-line-phone", { body: await page.screenshot(), contentType: "image/png" });

  const calls = await fakeCalls(request);
  expect(calls).toHaveLength(1);
  expect(calls[0].chat_id).toBe(TEST_CHAT_ID);
  expect(calls[0].authed).toBe(true);
});
