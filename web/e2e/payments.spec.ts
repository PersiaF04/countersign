import { expect, test } from "@playwright/test";

// Payment run (#344): the sample run shows one held Bluebell line, and a picked file is never shown as checked.
test("payment run holds Bluebell and says a new file is not checked", async ({ page }) => {
  await page.goto("/payments");
  await expect(page.getByRole("heading", { name: "1 of 4 held — £4,324.00" })).toBeVisible();
  const lines = page.getByRole("list", { name: "Payment lines" }).getByRole("listitem");
  await expect(lines).toHaveCount(4);
  await expect(lines.filter({ hasText: "Bluebell Coffee Imports" })).toContainText("Hold");
  await expect(page.getByRole("link", { name: "Download held lines (CSV)" })).toHaveAttribute("href", "/data/larkhall/payment_run_held.csv");
  await page.locator("input[type=file]").setInputFiles({ name: "next-week.csv", mimeType: "text/csv", buffer: Buffer.from("payee,amount\n") });
  await expect(page.getByRole("status").filter({ hasText: "Not checked: next-week.csv" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 of 4 held — £4,324.00" })).toBeVisible();
});
