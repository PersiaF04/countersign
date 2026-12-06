import { expect, test } from "@playwright/test";
import index from "../public/data/cases/index.json";

// Every sample case shows evidence chips beside its sign-off button; each opens the source drawer on its file.
for (const { id } of index.cases) {
  test(`${id}: evidence chips open their sources`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/cases/${id}`);
    const chips = page.getByRole("list", { name: "Evidence for this sign-off" }).getByRole("button");
    const n = await chips.count();
    expect(n, id).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const chip = chips.nth(i);
      const file = await chip.getAttribute("title");
      await chip.click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toBeVisible();
      if (file) await expect(drawer.getByRole("link").first()).toHaveText(file);
      await drawer.getByRole("button", { name: "Close" }).first().click();
      await expect(drawer).toBeHidden();
    }
  });
}
