// The first usable path (#580): a signed-in reviewer on a 390x844 phone edits the Larkhall reply, re-checks it and
// countersigns; the mirror sends it to the fake n8n, which stands in for the team's Telegram test chat.
import { expect, test } from "@playwright/test";

import { FAKE_N8N_URL, MIRROR_URL, PHONE_VIEWPORT, TEST_CHAT_ID, fakeCalls, openLarkhallSignOff, resetFakeCalls, signInAs, uniqueRef } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test.beforeAll(async ({ playwright }) => {
  const api = await playwright.request.newContext();
  expect((await api.get(`${FAKE_N8N_URL}/healthz`)).status()).toBe(200);
  expect((await api.get(`${MIRROR_URL}/product`)).status()).toBe(200);
  await api.dispose();
});

test("a reviewer on a phone sends an edited Larkhall reply to the team's test chat", async ({ page, context, request }, testInfo) => {
  await signInAs(context, "reviewer");
  await resetFakeCalls(request);
  const ref = uniqueRef();
  // Each "Mark as dealt with" and the countersign wait out a 5 s undo window.
  test.setTimeout(120_000);
  await openLarkhallSignOff(page);
  // Hydrated, with the delivery status and the decision log (catches dealt with on an earlier run) loaded.
  await page.waitForLoadState("networkidle");

  // The catches gate the countersign. Counted afresh each time, since the log can clear several at once.
  const mark = page.getByRole("button", { name: "Mark as dealt with" });
  for (let i = 0, n = await mark.count(); n > 0 && i < 10; i++, n = await mark.count()) {
    await mark.first().click();
    await expect(mark).toHaveCount(n - 1, { timeout: 20_000 });
  }
  await expect(mark).toHaveCount(0);

  const signOff = page.locator("#sign-off");
  await signOff.getByRole("button", { name: "Draft reply" }).click();
  const draft = signOff.getByRole("textbox", { name: /^Draft reply to / });
  const checked = signOff.getByText("Every £ and date checked against computed figures.");
  await expect(checked).toBeVisible({ timeout: 20_000 });
  await expect(draft).toBeEditable({ timeout: 30_000 });
  await draft.fill(`${await draft.inputValue()}\nRef ${ref}`);
  await signOff.getByRole("button", { name: "Re-check my edit" }).click();
  await expect(checked).toBeVisible({ timeout: 20_000 });
  await expect(draft).toHaveValue(new RegExp(`Ref ${ref}`));

  // At 390 the sign-off buttons sit in the bar pinned under #sign-off; the same button is hidden in the panel.
  const send = page.getByRole("button", { name: /^Countersign and send to / });
  await expect(send).toBeVisible({ timeout: 20_000 });
  await send.click();

  const result = signOff.getByText(/^Countersigned by .+ · Sent by Telegram to the team's test chat · n8n execution fake-\d+$/);
  await expect(result).toBeVisible({ timeout: 30_000 });
  await result.scrollIntoViewIfNeeded();
  await testInfo.attach("sign-off-result", { body: await signOff.screenshot(), contentType: "image/png" });
  await signOff.screenshot({ path: testInfo.outputPath("sign-off-result.png") });

  const calls = await fakeCalls(request);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ authed: true, chat_id: TEST_CHAT_ID });
  expect(String(calls[0].text)).toContain(`Ref ${ref}`);
});
