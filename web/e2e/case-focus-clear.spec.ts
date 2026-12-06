import { expect, test } from "@playwright/test";

// Below lg the workspace top bar and the case sign-off bar stay on screen. Tabbing through the
// case must scroll each focused control clear of both (key figures sat 30-61px under the bar).
test("case focus stays clear of the sticky bars at 390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cases/larkhall-deal-check");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator(".ws-topbar")).toBeVisible();
  await expect(page.locator(".signoff-bar")).toBeVisible();
  const covered: string[] = [];
  for (const key of [...Array(60).fill("Tab"), ...Array(60).fill("Shift+Tab")]) {
    await page.keyboard.press(key);
    const hit = await page.evaluate(() => {
      const f = document.activeElement as HTMLElement | null;
      const top = document.querySelector(".ws-topbar")?.getBoundingClientRect();
      const bar = document.querySelector(".signoff-bar")?.getBoundingClientRect();
      if (!f || f === document.body || f.closest(".ws-topbar, .signoff-bar") || !top || !bar) return null;
      const r = f.getBoundingClientRect();
      return r.top < top.bottom - 1 || r.bottom > bar.top + 1 ? (f.getAttribute("aria-label") ?? f.textContent ?? "").slice(0, 40) : null;
    });
    if (hit) covered.push(hit);
  }
  expect(covered).toEqual([]);
});
