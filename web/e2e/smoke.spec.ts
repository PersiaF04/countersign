import { expect, test, type Page } from "@playwright/test";

// Smoke tests on behaviour that should survive UI restructures:
// role and text selectors only, no CSS classes.

test("review desk loads and shows a case", async ({ page }) => {
  const res = await page.goto("/desk");
  expect(res?.status()).toBe(200);
  await expect(page.locator("body")).toContainText(/Larkhall|Hughes|can I take it/i);
});

test("landing page renders its h1 and links to the desk", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /try the sample firm/i }).first()).toHaveAttribute("href", "/desk?firm=sample");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
});

test("channels page links to the Telegram bot", async ({ page }) => {
  await page.goto("/channels");
  const link = page.getByRole("link", { name: /telegram/i }).first();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", /t\.me\/larkhall_fiona_bot/);
});

test("voice what-if answers a typed question in pounds", async ({ request }) => {
  const res = await request.post("/api/voice", { data: { text: "what if they pay in 30 days?" } });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { answer?: string };
  // With no ElevenLabs key in CI the route still returns the text answer.
  expect(body.answer).toContain("£");
});

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const path of ["/", "/desk"]) {
  test(`no horizontal scroll at 390px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await page.waitForLoadState("load");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
}
