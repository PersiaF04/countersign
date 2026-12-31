// First usable path (#580): a signed-in reviewer on a phone countersigns the Larkhall deal check and it reaches
// the team's test chat through the fake n8n.
import { expect, test } from "@playwright/test";

import { SENT_TO_TEST_CHAT } from "../../lib/liveMode";
import {
  countersignAndSend,
  expectSentToTestChat,
  makeDraftUnique,
  openLarkhallSignOff,
  openOnPhone,
  PHONE_VIEWPORT,
  resetFakeCalls,
  signInAs,
} from "../support/mirror";

test("a reviewer on a phone countersigns Larkhall and it is sent to the team's test chat", async ({ page, context, request }, testInfo) => {
  await openOnPhone(page);
  await signInAs(context, "reviewer");
  await resetFakeCalls(request);
  await openLarkhallSignOff(page);
  const signed = await makeDraftUnique(page);

  const result = await countersignAndSend(page);
  await expect(result).toHaveText(SENT_TO_TEST_CHAT, { timeout: 30_000 });
  await result.scrollIntoViewIfNeeded();
  await expect(result).toBeInViewport();
  const box = await result.boundingBox();
  expect(box, "result line box").not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE_VIEWPORT.width);
  await page.locator("#sign-off").screenshot({ path: testInfo.outputPath("phone-sign-off.png") });

  const call = await expectSentToTestChat(request);
  expect(call.text).toBe(signed);
});
