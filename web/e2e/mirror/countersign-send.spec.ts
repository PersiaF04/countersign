import { expect, test, type BrowserContext } from "@playwright/test";

import { FAKE_N8N_URL, TEST_CHAT_ID, signInAs } from "../support/mirror";

// First usable path on a phone (#580): a signed-in reviewer opens Larkhall from the desk, deals with the catch,
// countersigns the replayed draft and it goes to the test chat through the (fake) n8n, exactly once.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Call = { chat_id?: string; text?: string };

test("reviewer countersigns Larkhall's reply and it is sent by Telegram at 390", async ({ page, context, request }, info) => {
  await request.delete(`${FAKE_N8N_URL}/__calls`);
  // Chromium refuses a __Host- cookie set over http via addCookies, so take signInAs's cookie and send it as a header.
  let cookie = "";
  const capture = { addCookies: async (cs: { name: string; value: string }[]) => void (cookie = cs.map((c) => `${c.name}=${c.value}`).join("; ")) };
  await signInAs(capture as unknown as BrowserContext, "reviewer");
  await context.setExtraHTTPHeaders({ cookie });

  await page.goto("/desk");
  await page.getByRole("link", { name: /Can Larkhall take Steamline/ }).click();
  await page.waitForURL(/\/cases\/larkhall-deal-check/);

  // The Bluebell bank-change catch gates sign-off until it is dealt with (5s undo window first).
  await page.getByRole("button", { name: "Mark as dealt with" }).click();
  await expect(page.getByText(/Dealt with: Possible fake supplier email/)).toBeVisible({ timeout: 20_000 });

  // No model key in CI: the draft is the recorded replay.
  await page.getByRole("button", { name: "Draft reply" }).click();
  await expect(page.getByText(/^Replayed draft/)).toBeVisible({ timeout: 20_000 });

  const send = page.getByRole("button", { name: /^Countersign and send to Maya\b/ });
  await expect(send).toBeEnabled({ timeout: 20_000 }); // enabled once the draft has typed out and delivery is ready
  await expect(send).toHaveAccessibleName(/^Countersign and send to Maya:/);
  const onScreen = await page.getByRole("textbox", { name: "Draft reply to Maya" }).inputValue();
  expect(onScreen.trim()).not.toBe("");

  await send.tap();
  const result = page.getByText(/Sent by Telegram/).first();
  await expect(result).toBeVisible({ timeout: 20_000 });
  await result.scrollIntoViewIfNeeded();
  await info.attach("sent-by-telegram-390x844", { body: await page.screenshot(), contentType: "image/png" });

  const calls = (await (await request.get(`${FAKE_N8N_URL}/__calls`)).json()) as Call[];
  expect(calls).toHaveLength(1);
  expect(calls[0].chat_id).toBe(TEST_CHAT_ID);
  expect(calls[0].text).toBe(onScreen);
});
