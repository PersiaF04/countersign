import { expect, test, type Page } from "@playwright/test";

// On phones the header, sample banner and cards share one gutter, and the case sign-off bar's
// actions split the width evenly, so nothing reads as off centre (#574).
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

// Left and right content edges of the header (logo mark to Menu button), the sample banner (if shown) and the first card.
const edges = (page: Page) => page.evaluate(() => {
  const box = (el: Element | null, inner = false) => {
    if (!el) return null;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const pl = inner ? parseFloat(s.paddingLeft) : 0, pr = inner ? parseFloat(s.paddingRight) : 0;
    return { l: Math.round(r.left + pl), r: Math.round(document.documentElement.clientWidth - r.right + pr) };
  };
  const row = document.querySelector(".ws-topbar > div");
  return {
    header: { l: box(row?.querySelector("svg") ?? null)!.l, r: box(row?.lastElementChild ?? null)!.r },
    banner: box(document.querySelector("[data-sample-banner]"), true),
    card: box(document.querySelector("main")?.firstElementChild ?? null),
  };
});

test("desk header, banner and first card share one gutter at 390", async ({ page }) => {
  await page.goto("/desk");
  await expect(page.locator("main").first()).toBeVisible();
  const e = await edges(page);
  for (const b of [e.banner, e.card]) {
    if (!b) continue;
    expect(Math.abs(b.l - e.header.l)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.r - e.header.r)).toBeLessThanOrEqual(1);
  }
  expect(e.card).not.toBeNull();
});

test("case sign-off bar actions sit symmetrically around the centre at 390", async ({ page }) => {
  await page.goto("/cases/carter-tax-check");
  const bar = page.locator(".signoff-bar");
  await expect(bar).toBeVisible();
  const centres = await bar.locator("button").evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { c: r.left + r.width / 2, h: r.height }; }));
  expect(centres.length).toBe(2);
  expect(Math.abs(centres[0].c + centres[1].c - 390)).toBeLessThanOrEqual(2);
  for (const b of centres) expect(b.h).toBeGreaterThanOrEqual(44);
});
