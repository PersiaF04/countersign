import { expect, test } from "@playwright/test";

// The case header's "…" note menu at 390: the trigger and its items are full 44px targets, and
// the "Copied" / "Copy failed" status that appears after a copy must not push the trigger sideways.
test("note actions trigger holds still and its targets are 44px at 390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cases/larkhall-deal-check");
  const trigger = page.getByRole("button", { name: "Note actions" });
  await expect(trigger).toBeVisible();
  const before = (await trigger.boundingBox())!;
  expect(before.width).toBeGreaterThanOrEqual(44);
  expect(before.height).toBeGreaterThanOrEqual(44);
  await trigger.click();
  for (const name of ["Copy note", "Download .md"]) {
    expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Copy note" }).click();
  await expect(page.getByText(/^(Copied|Copy failed)/)).toBeVisible();
  for (let i = 0; i < 6; i++) {
    const b = (await trigger.boundingBox())!;
    expect(Math.abs(b.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.y - before.y)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(200);
  }
});
