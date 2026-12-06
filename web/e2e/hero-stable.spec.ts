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

test("hero columns top-align and the replay pane fits the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const eyebrow = page.getByText("Countersign, for accounting firms");
  const caption = page.getByText(/Sample case:/).first();
  const pane = page.getByLabel("Replay of the agent run");
  await expect(caption).toBeVisible();
  await expect(pane).toBeVisible();
  // Measure at rest: the lp-enter entrance (400ms + 70ms/i stagger) ends by ~700ms.
  await page.waitForTimeout(1000);
  const eyeTop = (await eyebrow.boundingBox())!.y;
  const capTop = (await caption.boundingBox())!.y;
  expect(Math.abs(eyeTop - capTop)).toBeLessThanOrEqual(8);
  const paneBottom = (await pane.boundingBox())!.y + (await pane.boundingBox())!.height;
  expect(paneBottom).toBeLessThanOrEqual(900);
});

// Persia caught the headline sliding against the agent run while scrolling (a sticky column).
// The two hero columns must scroll together: their vertical offset stays fixed.
test("hero columns keep their offset while the page scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 }).first();
  const pane = page.locator("figure").first();
  await expect(h1).toBeVisible();
  await page.waitForTimeout(1500);
  const offsets: number[] = [];
  for (const y of [0, 100, 200, 300]) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(100);
    offsets.push((await h1.boundingBox())!.y - (await pane.boundingBox())!.y);
  }
  for (const o of offsets) expect(Math.abs(o - offsets[0])).toBeLessThanOrEqual(1);
});
