// The first usable path (#580): on a phone, a signed-in reviewer countersigns the Larkhall reply and sees it went,
// by Telegram, to the team's test chat, with the n8n execution that sent it. Sample data only.
import { expect, test } from "@playwright/test";

import { SESSION_COOKIE } from "../../lib/auth/types";
import { SENT_TO_TEST_CHAT } from "../../lib/liveMode";
import {
  countersignAndSend,
  deliveryStatusAs,
  expectNoSideScroll,
  expectSentToTestChat,
  LARKHALL,
  makeDraftUnique,
  openLarkhallSignOff,
  openOnPhone,
  resetFakeCalls,
  seedSession,
} from "../support/mirror";

test("a reviewer countersigns the Larkhall reply on a phone and it goes to the team's test chat", async ({ page, request }, testInfo) => {
  await openOnPhone(page);
  // Signed in as a reviewer. Chromium won't take a __Host- cookie through addCookies (Playwright gives it a Domain), so it goes as a header.
  const { token } = seedSession("reviewer");
  await page.context().setExtraHTTPHeaders({ cookie: `${SESSION_COOKIE}=${token}` });
  await resetFakeCalls(request);
  await openLarkhallSignOff(page);
  const status = await deliveryStatusAs(page, LARKHALL);
  expect(status.status).toBe(200);
  expect(status.body).toMatchObject({ ready: true });
  await makeDraftUnique(page);
  const result = await countersignAndSend(page);
  await expect(result).toHaveText(SENT_TO_TEST_CHAT);
  await expectSentToTestChat(request);
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath("usable-path-390x844.png") });
});
