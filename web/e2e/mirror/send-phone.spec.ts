// The first usable path (#580): on a phone, a signed-in reviewer countersigns Larkhall and it goes to the test chat.
import { expect, test } from "@playwright/test";

import { countersignAndSend, makeDraftUnique, openLarkhallSignOff, PHONE_VIEWPORT, signInAs } from "../support/mirror";

test.use({ viewport: PHONE_VIEWPORT });

test("a reviewer countersigns the Larkhall deal-check on a phone and it is sent to the team's test chat", async ({ context, page }) => {
  // Playwright derives `secure` from the cookie url, so an http url makes the __Host- cookie invalid. Set it for
  // https on the same host: host-only and secure, and Chromium still sends it to http://127.0.0.1.
  const https = new Proxy(context, {
    get: (t, k) => k === "addCookies"
      ? (cs: Parameters<typeof context.addCookies>[0]) => t.addCookies(cs.map((c) => ({ ...c, url: c.url?.replace(/^http:/, "https:") })))
      : Reflect.get(t, k, t),
  });
  await signInAs(https, "reviewer");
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
