import { expect, test } from "@playwright/test";

// The case header's "…" note menu at 390: the trigger and its items are full 44px targets, and the
// longest copy status ("Copy failed: use Download .md") must not push the trigger or the case below it
// (it shoved the case tabs down 23px until this test).
test("note actions targets are 44px and the copy status moves nothing at 390", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
    document.execCommand = () => false;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cases/larkhall-deal-check");
  const trigger = page.getByRole("button", { name: "Note actions" });
  const tabs = page.getByRole("navigation", { name: "Case views" });
  await expect(trigger).toBeVisible();
  const before = (await trigger.boundingBox())!;
  const tabsY = (await tabs.boundingBox())!.y;
  expect(before.width).toBeGreaterThanOrEqual(44);
  expect(before.height).toBeGreaterThanOrEqual(44);
  await trigger.click();
  for (const name of ["Copy note", "Download .md"]) {
    expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Copy note" }).click();
  await expect(page.getByText("Copy failed: use Download .md")).toBeVisible();
  for (let i = 0; i < 6; i++) {
    const b = (await trigger.boundingBox())!;
    expect(Math.abs(b.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.y - before.y)).toBeLessThanOrEqual(1);
    expect(Math.abs((await tabs.boundingBox())!.y - tabsY)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(200);
  }
});
