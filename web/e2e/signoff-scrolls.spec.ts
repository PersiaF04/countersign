import { expect, test } from "@playwright/test";

// #351: Persia wants (6 Dec, from a recording) the sign-off panel to scroll with the page, never pinned or sliding on its own. Sample its
// on-screen top every frame, with motion on, through load and wheel scrolling: top + scrollY must never change.
for (const [width, height] of [[1280, 800], [1600, 900]]) {
  for (const path of ["/cases/carter-tax-check", "/cases/larkhall-deal-check", "/cases/hughes-cis-check"]) {
    test(`${path} at ${width}x${height}: sign-off panel moves only with the page`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        const w = window as unknown as { tops: number[] };
        w.tops = [];
        const tick = () => {
          const h = [...document.querySelectorAll("h2")].find((e) => e.textContent?.trim() === "Sign-off");
          const r = h?.closest("section")?.getBoundingClientRect();
          if (r && r.height > 0) w.tops.push(Math.round((r.top + window.scrollY) * 10) / 10);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.goto(path, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000);
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
      for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); }
      await page.waitForTimeout(300);
      const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops);
      expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 600), "page scrolls far enough").toBe(true);
      expect(tops.length).toBeGreaterThan(30);
      expect([...new Set(tops)], "distinct panel page offsets after first paint").toHaveLength(1);
    });
  }
}
