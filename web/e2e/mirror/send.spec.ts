// First usable path (#580): a signed-in reviewer on a phone countersigns Larkhall's checked draft and it reaches the test chat.
import { expect, test } from "@playwright/test";

import {
  countersignAndSend, makeDraftUnique, onlyFakeCall, openLarkhallSignOff, PHONE_VIEWPORT, resetFakeCalls, signInAs, TEST_CHAT_ID,
} from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("a reviewer countersigns Larkhall on a phone and it is sent to the test chat", async ({ page, context, request }, info) => {
  await resetFakeCalls(request);
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  const text = await makeDraftUnique(page);
  const line = await countersignAndSend(page);
  await expect(line).toHaveText(/^Sent by Telegram to the team's test chat · n8n execution fake-\d+$/, { timeout: 15_000 });
  await line.scrollIntoViewIfNeeded();
  await info.attach("sent-line-390px", { body: await page.screenshot(), contentType: "image/png" });
  const call = await onlyFakeCall(request);
  await info.attach("fake-n8n-call", { body: JSON.stringify(call, null, 2), contentType: "application/json" });
  expect(call.chat_id).toBe(TEST_CHAT_ID);
  expect(call.text).toBe(text);
  expect(call.authed).toBe(true);
});
