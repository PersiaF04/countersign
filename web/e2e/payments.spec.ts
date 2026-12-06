import { expect, test } from "@playwright/test";

// Payment run (#344): the sample run shows one held Bluebell line; "Check this run" posts the file to the real
// route (#461), so a bad file is named as unchecked and a real run comes back with the engine's verdict.
test("payment run holds Bluebell and checks an uploaded file honestly", async ({ page }) => {
  await page.goto("/payments");
  await expect(page.getByRole("heading", { name: "1 of 4 held — £4,324.00" })).toBeVisible();
  const lines = page.getByRole("list", { name: "Payment lines" }).getByRole("listitem");
  await expect(lines).toHaveCount(4);
  await expect(lines.filter({ hasText: "Bluebell Coffee Imports" })).toContainText("Hold");
  const heldCsv = page.getByRole("link", { name: "Download held lines (CSV)" });
  // The held CSV now comes inline in the payment-run response (#496), so the link is a data: URL.
  await expect(heldCsv).toHaveAttribute("href", /^data:text\/csv/);
  await expect(heldCsv).toHaveAttribute("download", "payment_run_held.csv");
  expect(decodeURIComponent((await heldCsv.getAttribute("href")) ?? "")).toContain("Bluebell Coffee Imports");
  // A file the engine cannot read is named as an error — never shown as checked — and the sample run stays.
  await page.locator("input[type=file]").setInputFiles({ name: "next-week.csv", mimeType: "text/csv", buffer: Buffer.from("payee,amount\n") });
  await expect(page.getByRole("alert").filter({ hasText: "next-week.csv" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 of 4 held — £4,324.00" })).toBeVisible();
  // A real run posts to POST /api/payment-runs and the engine's result replaces the sample.
  await page.locator("input[type=file]").setInputFiles({ name: "run.csv", mimeType: "text/csv", buffer: Buffer.from("payee,sort_code,account,iban,amount,reference,invoice\nBluebell Coffee Imports,12-39-99,99887766,,100.00,TEST-1,\n") });
  await expect(page.getByRole("list", { name: "Payment lines" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /held|to check|lines pass/ })).toBeVisible();
});
