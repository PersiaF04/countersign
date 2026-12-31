// The first usable path (#580): on a phone, a signed-in reviewer countersigns the Larkhall deal-check and it goes to the team's test chat.
import { expect, test } from "@playwright/test";

import { SESSION_COOKIE } from "../../lib/auth/types";
import { SENT_TO_TEST_CHAT } from "../../lib/liveMode";
import { countersignAndSend, expectSentToTestChat, makeDraftUnique, MIRROR_URL, openLarkhallSignOff, openOnPhone, PHONE_VIEWPORT, resetFakeCalls, seedSession } from "../support/mirror";

const NOT_ON_PATH = /sign-?up|register|pay|billing|checkout|pricing|legal|terms|privacy/i;

test("a reviewer countersigns the Larkhall deal-check on a 390px phone and it reaches the test chat", async ({ page, context, request }, testInfo) => {
  const visited: string[] = [];
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) visited.push(new URL(f.url()).pathname); });
  await openOnPhone(page);
  expect(page.viewportSize()).toEqual(PHONE_VIEWPORT);
  // signInAs(context, "reviewer") minus its `secure: true`: Chromium rejects a Secure cookie for the http:// mirror.
  const { token } = seedSession("reviewer");
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: MIRROR_URL, httpOnly: true, sameSite: "Lax" }]);
  await resetFakeCalls(request);
  await openLarkhallSignOff(page);
  const signed = await makeDraftUnique(page);

  const line = await countersignAndSend(page);
  await expect(line).toHaveText(SENT_TO_TEST_CHAT, { timeout: 30_000 });
  expect((await expectSentToTestChat(request)).text).toBe(signed);

  const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(clientWidth).toBe(390);
  expect(scrollWidth, "no horizontal scroll at 390px").toBeLessThanOrEqual(clientWidth);
  expect(visited.filter((p) => NOT_ON_PATH.test(p)), "no sign-up, payment or legal page").toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/cases/larkhall-deal-check");

  await line.scrollIntoViewIfNeeded();
  await testInfo.attach("sign-off-390px", { body: await page.screenshot(), contentType: "image/png" });
});
