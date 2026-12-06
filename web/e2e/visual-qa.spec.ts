import { expect, test, type Page } from "@playwright/test";

// Visual QA on every page at phone and desktop width: the classes of bug Persia keeps finding by eye
// (text sliding while scrolling, layout shift while content animates in, sideways scroll, unreadable text).
// Each check measures the rendered page; a failure names the page, width and element.

const PAGES = ["/", "/desk", "/cases/larkhall-deal-check", "/cases/carter-tax-check", "/cases/larkhall-receipts-chase/receipts", "/cases/jordan-lee-receipts-chase/receipts", "/client/larkhall", "/client/carter", "/client/jordan-lee", "/clients", "/channels", "/product", "/automations", "/settings", "/settings/team", "/sign-in", "/invite?token=x", "/upload", "/security", "/payments", "/pricing"];
const WIDTHS = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];
// Elements allowed to stay put while the page scrolls: the app header and anything marked on purpose.
const STICKY_OK = "header, [role=banner], [data-sticky-ok], [data-sticky-ok] *, header *";

async function open(page: Page, path: string) {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  const res = await page.goto(path, { waitUntil: "networkidle" });
  expect(res?.status(), `${path} status`).toBeLessThan(400);
  await page.waitForTimeout(2500); // let entrances and replays run
}

for (const vp of WIDTHS) {
  for (const path of PAGES) {
    test(`${path} at ${vp.name}: no layout shift, no sideways scroll, readable text, nothing slides on scroll`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await open(page, path);

      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      expect(cls, `${path} ${vp.name}: cumulative layout shift`).toBeLessThan(0.1);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} ${vp.name}: page is wider than the screen`).toBeLessThanOrEqual(1);

      const tiny = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
            return own && r.width > 0 && r.height > 0 && parseFloat(getComputedStyle(el).fontSize) < 11.5
              && getComputedStyle(el).visibility !== "hidden" && !el.closest("[aria-hidden=true], .sr-only, svg");
          })
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 30)}" ${getComputedStyle(el).fontSize}`),
      );
      expect(tiny, `${path} ${vp.name}: text under 12px`).toEqual([]);

      // Headings and paragraphs must either scroll with the page or stay pinned from the first frame; one that
      // moves in both the document and the viewport slides then pins (the hero and sign-off bugs).
      // Entrances are off under reduced motion, so any movement left is sticky or fixed text sliding.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload({ waitUntil: "load" });
      await page.waitForTimeout(800);
      const sample = () =>
        page.evaluate((ok) =>
          [...document.querySelectorAll("h1, h2, h3, main p")].slice(0, 40).map((el) =>
            { const r = el.getBoundingClientRect(); return el.matches(ok) || r.width === 0 || r.height === 0 ? null : [Math.round(r.top + window.scrollY), Math.round(r.top)]; }), STICKY_OK);
      const before = await sample();
      const drift: string[] = [];
      for (const y of [150, 300, 600]) {
        await page.evaluate((v) => window.scrollTo(0, v), y);
        await page.waitForTimeout(150);
        const now = await sample();
        now.forEach((at, i) => {
          const was = before[i];
          if (!at || !was) return;
          const moved = Math.min(Math.abs(at[0] - was[0]), Math.abs(at[1] - was[1]));
          if (moved > 8) drift.push(`element ${i} moved ${moved}px at scroll ${y}`);
        });
      }
      expect(drift, `${path} ${vp.name}: text slides while scrolling`).toEqual([]);
    });
  }
}
