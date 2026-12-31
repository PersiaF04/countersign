// First usable path (#580): a signed-in reviewer countersigns the Larkhall reply on a phone and it reaches the test chat.
import { expect, test } from "@playwright/test";

import { TEST_CHAT_NOTE } from "../../lib/liveMode";
import replay from "../../public/data/replay/draft.json";
import { fakeCalls, openLarkhallSignOff, PHONE_VIEWPORT, resetFakeCalls, signInAs, TEST_CHAT_ID } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("a reviewer countersigns and sends to the team's test chat on a phone", async ({ page, context, request }) => {
  await signInAs(context, "reviewer");
  await resetFakeCalls(request);
  await openLarkhallSignOff(page);
  // On a phone the panel's own buttons are hidden (lg:flex); the visible one is in the fixed sign-off bar.
  await page.getByRole("button", { name: /^Countersign and send to/ }).click();
  // The send runs only after the 5 s undo window, longer than the default expect timeout.
  const result = page.locator("#sign-off p.mt-2").last();
  await expect(result).toContainText("Countersigned by ", { timeout: 20_000 });
  await expect(result).toContainText(TEST_CHAT_NOTE);
  await expect(result).toContainText("n8n execution fake-");
  await result.scrollIntoViewIfNeeded();
  const shot = test.info().outputPath("send-result.png");
  await page.screenshot({ path: shot });
  await test.info().attach("send-result", { path: shot, contentType: "image/png" });

  const calls = await fakeCalls(request);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ authed: true, chat_id: TEST_CHAT_ID, text: replay.draft });
});
