// First usable path (#580): on a phone, a signed-in reviewer countersigns Larkhall's deal check and sees it went
// to the team's test chat, with the n8n execution id.
import { expect, test } from "@playwright/test";

import { SENT_TO_TEST_CHAT, sentReason } from "../../lib/liveMode";
import { PHONE_VIEWPORT, countersignAndSend, expectSentToTestChat, makeDraftUnique, openLarkhallSignOff, resetFakeCalls, signInAs } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("a reviewer countersigns Larkhall's deal check on a phone and it reaches the test chat", async ({ page, context, request }, info) => {
  await resetFakeCalls(request);
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  const text = await makeDraftUnique(page);
  const result = await countersignAndSend(page);
  await expect(result).toContainText(sentReason("fake-1", true), { timeout: 30_000 });
  const line = (await result.innerText()).trim(); // "Countersigned by … · <delivery reason>"
  expect(line.slice(line.indexOf("Sent by"))).toMatch(SENT_TO_TEST_CHAT);
  const call = await expectSentToTestChat(request);
  expect(call.text).toBe(text);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE_VIEWPORT.width);
  const shot = info.outputPath("usable-path-phone.png");
  await page.locator("#sign-off").screenshot({ path: shot });
  await info.attach("usable-path-phone", { path: shot, contentType: "image/png" });
});
