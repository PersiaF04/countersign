// The first usable path (#580): on a phone, a signed-in reviewer countersigns Larkhall and it goes to the test chat.
import { expect, test } from "@playwright/test";

import { countersignAndSend, makeDraftUnique, openLarkhallSignOff, PHONE_VIEWPORT, signInAs } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("a reviewer countersigns the Larkhall deal-check on a phone and it is sent to the team's test chat", async ({ context, page }) => {
  await signInAs(context, "reviewer");
  const seen: string[] = [];
  page.on("framenavigated", (f) => { if (f === page.mainFrame() && f.url().startsWith("http")) seen.push(new URL(f.url()).pathname); });
  await openLarkhallSignOff(page);
  await makeDraftUnique(page);
  const result = await countersignAndSend(page);
  await expect(result).toContainText("Sent by Telegram to the team's test chat", { timeout: 15_000 });
  // From /desk straight to the case: no sign-up, payment or legal page on the way.
  expect(seen.filter((p) => /sign-?up|pay|billing|checkout|legal|terms|privacy/i.test(p))).toEqual([]);
  expect(seen[0]).toBe("/desk");
  await page.locator("#sign-off").screenshot({ path: test.info().outputPath("send-phone-390.png") });
});
