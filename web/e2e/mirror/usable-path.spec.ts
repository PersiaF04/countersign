// The first usable path (#580): a signed-in reviewer on a phone countersigns the Larkhall reply and it reaches
// the team's test chat, once, through the fake n8n.
import { expect, test } from "@playwright/test";

import { SENT_TO_TEST_CHAT } from "../../lib/liveMode";
import {
  FAKE_N8N_URL,
  PHONE_VIEWPORT,
  countersignAndSend,
  expectSentToTestChat,
  makeDraftUnique,
  openLarkhallSignOff,
  resetFakeCalls,
  signInAs,
} from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test.beforeAll(async ({ request }) => {
  expect((await request.get(`${FAKE_N8N_URL}/healthz`)).status(), "fake n8n /healthz").toBe(200);
});

test("a reviewer on a phone countersigns and sends to the team's test chat", async ({ page, context, request }, testInfo) => {
  test.setTimeout(120_000);
  await resetFakeCalls(request);
  // Chromium rejects a Secure cookie set for an http:// URL ("Invalid cookie fields"), and the mirror runs on
  // http://127.0.0.1. Drop Secure for http URLs only; the follow-up is to fix this in support/mirror.ts.
  const addCookies = context.addCookies.bind(context);
  context.addCookies = (cookies) =>
    addCookies(cookies.map((c) => (c.url?.startsWith("http://") ? { ...c, secure: false } : c)));
  await signInAs(context, "reviewer");
  await openLarkhallSignOff(page);
  const signed = await makeDraftUnique(page);
  const line = await countersignAndSend(page);

  await expect(line).toHaveText(SENT_TO_TEST_CHAT, { timeout: 30_000 });
  expect((await expectSentToTestChat(request)).text).toBe(signed);
  const width = await page.evaluate(() => document.scrollingElement!.scrollWidth);
  expect(width, "no sideways scroll at 390px").toBeLessThanOrEqual(PHONE_VIEWPORT.width);

  await page.locator("#sign-off").screenshot({ path: testInfo.outputPath("phone-sign-off.png") });
  await testInfo.attach("phone-sign-off", { path: testInfo.outputPath("phone-sign-off.png"), contentType: "image/png" });
});
