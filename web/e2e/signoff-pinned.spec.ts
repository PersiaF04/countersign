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

// #351 regression: the panel's sticky `top` is measured once. Anything that shifts the layout above it later
// (a late fetch, a font swap, a card growing) leaves the panel pinned at the stale offset — it drifts.
for (const width of [1440, 1846]) {
  for (const path of ["/cases/carter-tax-check", "/cases/larkhall-deal-check"]) {
    test(`${path} at ${width}: sign-off panel re-pins when content above it grows`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: "networkidle" });
      const pinned = page.locator('div[class*="lg:sticky"]').first();
      await expect(pinned).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 600));
      const before = await pinned.evaluate((el) => parseFloat(el.style.top));
      // Content landing above the panel after first paint — same shift a late fetch or font causes.
      await page.evaluate(() => {
        const block = document.createElement("div");
        block.style.height = "200px";
        document.querySelector(".overflow-x-clip")!.prepend(block);
      });
      await expect.poll(async () => parseFloat(await pinned.evaluate((el) => el.style.top))).toBeGreaterThan(before + 150);
      const tops: number[] = [];
      for (const y of [600, 300, 0]) {
        await page.evaluate((v) => window.scrollTo(0, v), y);
        await page.waitForTimeout(150);
        tops.push((await pinned.boundingBox())!.y);
      }
      expect(Math.max(...tops) - Math.min(...tops), `panel tops after shift ${tops.join(", ")}`).toBeLessThanOrEqual(2);
    });
  }
}
