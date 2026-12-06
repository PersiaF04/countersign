import { expect, test } from "@playwright/test";

// Onboarding (#209): the desk shows the checklist until it is skipped or done; opening a case ticks the last step.
test("opening a case completes the checklist and it leaves the desk", async ({ page }) => {
  await page.goto("/desk");
  const card = page.getByRole("region", { name: "Getting started" });
  await expect(card.getByText("4 of 5 done")).toBeVisible();
  await card.getByRole("link", { name: "Open the first checked case" }).click();
  await page.waitForURL(/\/cases\//);
  await page.waitForFunction(() => localStorage.getItem("countersign.onboarding.case-opened") === "1"); // after hydration
  await page.goto("/desk");
  await expect(page.getByRole("heading", { name: "Getting started" })).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.getByText("5 of 5 done")).toBeVisible();
});

test("skip is remembered on the desk", async ({ page }) => {
  await page.goto("/desk");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Skip for now" })).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Show it on the desk again" })).toBeVisible();
});
