// #580 primary flow on a phone: a signed-in reviewer countersigns the Larkhall deal-check and it goes to the team's test chat.
import { expect, test } from "@playwright/test";

import { countersignAndSend, fakeCalls, openLarkhallSignOff, PHONE_VIEWPORT, resetFakeCalls, signInAs, TEST_CHAT_ID, uniqueRef } from "../support/mirror";

test("reviewer countersigns and sends the Larkhall reply to the team's test chat on a phone", async ({ page, context, request }, info) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  await signInAs(context, "reviewer");
  await resetFakeCalls(request);
  await openLarkhallSignOff(page);

  // A run-unique ref keeps the decision id fresh, so a CI retry is not refused as already sent.
  const panel = page.locator("#sign-off");
  const draft = panel.getByRole("textbox", { name: /^Draft reply to/ });
  if (!(await draft.isVisible())) await panel.getByRole("button", { name: "Draft reply" }).click();
  await expect(draft).toBeEditable({ timeout: 30_000 });
  await expect(draft).not.toHaveValue("");
  await draft.fill(`${await draft.inputValue()}\n\nRef ${uniqueRef()}`);
  await panel.getByRole("button", { name: "Re-check my edit" }).click();
  await expect(panel.getByText("Every £ and date checked against computed figures.")).toBeVisible();

  const result = await countersignAndSend(page);
  await expect(result).toHaveText(/Sent by Telegram to the team's test chat · n8n execution fake-\d+/);
  await result.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("send-test-chat-phone.png") });

  const calls = await fakeCalls(request);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ chat_id: TEST_CHAT_ID, authed: true, action: "approve" });
});
