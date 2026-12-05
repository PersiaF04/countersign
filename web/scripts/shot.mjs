// Headless QA screenshots of the review screen at 1440 px.
// Usage: npm run build && npx next start -p 3123 & ; npm i --no-save playwright ; node scripts/shot.mjs [url]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:3123/";
const out = new URL("./out/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.getByText("Verdict").first().waitFor();
  await page.screenshot({ path: out + "01-first-screen.png" });
  await page.screenshot({ path: out + "02-full.png", fullPage: true });
  await page.locator("section", { hasText: "Cash with and without" }).screenshot({ path: out + "02b-chart.png" });

  // Figure chip opens the source drawer.
  await page.locator("section button").filter({ hasText: "£" }).first().click();
  await page.screenshot({ path: out + "03-drawer.png" });
  await page.getByRole("button", { name: "Close" }).click();

  // 30/60/90 toggle and roast slider change the numbers.
  const whatIf = page.getByText("What if").locator("..");
  const read = () => whatIf.locator("p").innerText();
  const before = await read();
  await page.getByRole("button", { name: "30 days" }).click();
  const at30 = await read();
  await page.locator('input[type="range"]').fill("0");
  const lowRoast = await read();
  console.log(JSON.stringify({ before, at30, lowRoast }));
  await whatIf.screenshot({ path: out + "04-what-if.png" });

  // Draft panel with the replay.
  await page.getByRole("button", { name: "Draft reply" }).click();
  await page.getByText(/checked against|Not matching|Draft failed/).first().waitFor({ timeout: 20000 });
  await page.getByText("Draft reply to Maya").locator("..").screenshot({ path: out + "05-draft.png" });

  // Approve shows saved / not-saved.
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByText(/^(Saved|Not saved)/).first().waitFor();
  await page.screenshot({ path: out + "06-approved.png" });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(JSON.stringify({ horizontalOverflow: overflow }));
} finally {
  await browser.close();
}
