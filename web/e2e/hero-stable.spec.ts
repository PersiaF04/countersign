import { expect, test } from "@playwright/test";

// The agent run replays beside the hero. Its pane must keep its final height from the
// first frame, so the headline never slides as steps finish (it did at 1440 until this test).
test("landing headline does not move while the agent run replays", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 }).first();
  await expect(h1).toBeVisible();
  await page.waitForTimeout(400);
  const first = (await h1.boundingBox())!.y;
  const tops: number[] = [];
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(500);
    tops.push((await h1.boundingBox())!.y);
  }
  for (const y of tops) expect(Math.abs(y - first)).toBeLessThanOrEqual(1);
});
