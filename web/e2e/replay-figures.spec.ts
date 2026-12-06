import { expect, test } from "@playwright/test";

// A count-up renders figures that were never true (Persia caught "£20,644.01" where the
// real figure is £20,779.62). During the replay, every £ string on screen must equal a
// figure that exists in deal.json — the product's promise is "every figure checked".

const MONEY = /-?£[\d,]+(?:\.\d+)?/g;
const gbp = (p: number) =>
  (p < 0 ? "-" : "") +
  "£" +
  (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Every representable figure: each `pence` value formatted, plus literal £ strings in copy.
function figures(node: unknown, out: Set<string>) {
  if (node == null) return;
  if (typeof node === "string") for (const m of node.matchAll(MONEY)) out.add(m[0]);
  else if (Array.isArray(node)) node.forEach((v) => figures(v, out));
  else if (typeof node === "object")
    for (const [k, v] of Object.entries(node)) {
      if (k === "pence" && typeof v === "number") out.add(gbp(v));
      figures(v, out);
    }
}

async function allowed(page: import("@playwright/test").Page) {
  const deal = await page.evaluate(async () => (await fetch("/data/deal.json")).json());
  const set = new Set<string>();
  figures(deal, set);
  return set;
}

test("every figure shown during the hero replay is real", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const pane = page.getByLabel("Replay of the agent run");
  await expect(pane).toBeVisible();
  const ok = await allowed(page);
  expect(ok.size).toBeGreaterThan(0);
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    for (const m of (await pane.innerText()).matchAll(MONEY)) seen.add(m[0]);
    await page.waitForTimeout(450);
  }
  for (const m of (await pane.innerText()).matchAll(MONEY)) seen.add(m[0]);
  expect([...seen].filter((s) => !ok.has(s))).toEqual([]);
});

test("every figure shown while the case run replays is real", async ({ page }) => {
  await page.goto("/cases/larkhall-deal-check");
  await page.locator("#evidence summary").click();
  const run = page.locator("#agent-run");
  await expect(run).toBeVisible();
  const ok = await allowed(page);
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    for (const m of (await run.innerText()).matchAll(MONEY)) seen.add(m[0]);
    await page.waitForTimeout(450);
  }
  expect([...seen].filter((s) => !ok.has(s))).toEqual([]);
});
