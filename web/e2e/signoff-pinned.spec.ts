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

// #351 again: a JS re-pin (#540) and the card's rise entrance still moved the panel after first paint. Sample its
// on-screen top every frame, with motion on, through load, a late layout shift in column one, and wheel scrolling.
for (const [width, height] of [[1280, 800], [1600, 900]]) {
  for (const path of ["/cases/carter-tax-check", "/cases/larkhall-deal-check", "/cases/hughes-cis-check"]) {
    test(`${path} at ${width}x${height}: sign-off panel top never changes after first paint`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        const w = window as unknown as { tops: number[] };
        w.tops = [];
        const tick = () => {
          const h = [...document.querySelectorAll("h2")].find((e) => e.textContent?.trim() === "Sign-off");
          const r = h?.closest("section")?.getBoundingClientRect();
          if (r && r.height > 0) w.tops.push(Math.round(r.top * 10) / 10);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.goto(path, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000);
      // Late content (a fetch landing, a card growing) in the main column must not reach the panel.
      await page.evaluate(() => document.querySelector("h1")?.closest("header")?.prepend(Object.assign(document.createElement("div"), { style: "height:200px" })));
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); }
      await page.waitForTimeout(300);
      const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops);
      expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 600), "page scrolls far enough").toBe(true);
      expect(tops.length).toBeGreaterThan(30);
      expect([...new Set(tops)], "distinct panel tops after first paint").toHaveLength(1);
    });
  }
}
