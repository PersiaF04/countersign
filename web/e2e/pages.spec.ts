import { expect, test } from "@playwright/test";

// One smoke test per app route not covered elsewhere: it serves a 200, shows a real h1, and doesn't
// scroll sideways on a phone. Desk, cases, channels, payments and settings have their own specs.
const PAGES: [string, RegExp][] = [
  ["/automations", /Automations/],
  ["/clients", /Clients/],
  ["/client/larkhall", /Your questions/],
  ["/client/a-client-id-only-the-link-knows", /link didn't open|Opening your link/],
  ["/hughes", /contractor/i],
  ["/invite", /Accept invite/],
  ["/pricing", /per practice/],
  ["/product", /Every figure checked/],
  ["/security", /Security/],
  ["/settings/team", /Team/],
  ["/sign-in", /Sign in/],
  ["/upload", /Client files/],
  ["/cases/larkhall-receipts-chase/receipts", /Larkhall/],
];

for (const [path, h1] of PAGES) {
  test(`${path} loads and names itself`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(h1);
  });

  test(`${path} doesn't scroll sideways on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  });
}
