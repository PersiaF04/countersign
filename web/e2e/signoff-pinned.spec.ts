import { expect, test } from "@playwright/test";

// #351: the sign-off panel sat 219px down, slid for the first ~200px of scroll, then pinned.
// It must hold one position on screen from the first frame.
for (const width of [1440, 1846]) {
  for (const path of ["/cases/carter-tax-check", "/cases/larkhall-deal-check"]) {
    test(`${path} at ${width}: sign-off panel does not move while scrolling`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: "networkidle" });
      const panel = page.locator("section", { has: page.getByRole("heading", { name: "Sign-off", exact: true }) });
      await expect(panel).toBeVisible();
      const tops: number[] = [];
      for (const y of [0, 150, 300, 600]) {
        await page.evaluate((v) => window.scrollTo(0, v), y);
        await page.waitForTimeout(150);
        tops.push((await panel.boundingBox())!.y);
      }
      expect(await page.evaluate(() => window.scrollY), "page scrolls far enough to test").toBe(600);
      expect(Math.max(...tops) - Math.min(...tops), `panel tops ${tops.join(", ")}`).toBeLessThanOrEqual(2);
    });
  }
}
