// First usable path (#580): a signed-in reviewer on a phone countersigns Larkhall's deal-check and the reply goes to the test chat.
import { expect, test } from "@playwright/test";

import {
  countersignAndSend,
  FAKE_N8N_URL,
  makeDraftUnique,
  onlyFakeCall,
  openLarkhallSignOff,
  PHONE_VIEWPORT,
  resetFakeCalls,
  SENT_LINE,
  signInAs,
  TEST_CHAT_ID,
} from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("reviewer countersigns Larkhall on a phone and it sends to the test chat", async ({ page, context, request }) => {
  await resetFakeCalls(request);
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  const signed = await makeDraftUnique(page);
  const result = await countersignAndSend(page);

  await expect(result).toBeVisible();
  await expect(result).toHaveText(SENT_LINE, { timeout: 30_000 });
  console.log(`result line: ${await result.innerText()}`);

  const call = await onlyFakeCall(request);
  console.log(`fake n8n call: ${JSON.stringify({ chat_id: call.chat_id, authed: call.authed })}`);
  expect(call.authed).toBe(true);
  expect(call.chat_id).toBe(TEST_CHAT_ID);
  expect(call.text).toBe(signed);

  expect(new URL(page.url()).pathname).toBe("/cases/larkhall-deal-check");
  await expect(page.getByRole("heading", { name: /^(Sign in|Payment run)$/ })).toHaveCount(0);
});

test("fake n8n answers /healthz", async ({ request }) => {
  expect((await request.get(`${FAKE_N8N_URL}/healthz`)).status()).toBe(200);
});
