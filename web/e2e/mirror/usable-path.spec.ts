// The first usable path (#580): on a phone, a signed-in reviewer countersigns the Larkhall reply and it goes by Telegram.
import { expect, test } from "@playwright/test";

import { FAKE_N8N_URL, TEST_CHAT_ID, fakeCalls, resetFakeCalls, signInAs } from "../support/mirror";

test.use({ viewport: { width: 390, height: 844 } });

test("fake n8n answers /healthz", async ({ request }) => {
  expect((await request.get(`${FAKE_N8N_URL}/healthz`)).status()).toBe(200);
});

test("reviewer countersigns the Larkhall reply on a phone and it is sent by Telegram", async ({ page, context, request }, testInfo) => {
  test.setTimeout(90_000);
  await resetFakeCalls(request);
  await signInAs(context, "reviewer");

  await page.goto("/desk");
  // The Larkhall deal check is the Larkhall case with a drafted reply.
  await page.getByRole("link", { name: /Can Larkhall take Steamline/ }).first().click();
  await page.waitForURL(/\/cases\/larkhall-deal-check/);

  // The sample's cached draft (no model key), checked against the computed figures.
  await page.getByRole("button", { name: "Draft reply" }).first().click();
  await expect(page.getByText("Every £ and date checked against computed figures.").first()).toBeVisible();
  const box = page.getByRole("textbox", { name: "Draft reply to Maya" });
  await expect(box).not.toHaveAttribute("readonly", { timeout: 30_000 });
  const draft = await box.inputValue();
  expect(draft.trim().length).toBeGreaterThan(0);

  // Countersigning waits on the open catches, so deal with each first (each waits out its undo window).
  const marks = page.getByRole("button", { name: "Mark as dealt with" });
  for (let n = await marks.count(); n > 0; n--) {
    await marks.first().click();
    await expect(marks).toHaveCount(n - 1, { timeout: 15_000 });
  }

  // Below lg the inline sign-off row is hidden; the phone's bottom bar carries the same accessible name.
  const send = page.getByRole("button", { name: /^Countersign and send to Maya/ }).filter({ visible: true }).first();
  await expect(send).toBeVisible();
  await expect(send).not.toHaveAttribute("aria-disabled", "true");
  await send.click();

  const result = page.getByText(/Sent by Telegram/).first();
  await expect(result).toBeVisible({ timeout: 15_000 });
  await result.scrollIntoViewIfNeeded();
  await testInfo.attach("sent-by-telegram-390", { body: await page.screenshot(), contentType: "image/png" });

  const calls = await fakeCalls(request);
  console.log(`fake n8n calls: ${JSON.stringify(calls.map((c) => ({ chat_id: c.chat_id, text: c.text })))}`);
  expect(calls).toHaveLength(1);
  expect(calls[0].chat_id).toBe(TEST_CHAT_ID);
  expect(calls[0].text).toBe(draft);
});
