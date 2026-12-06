// Run: node --experimental-strip-types --test web/lib/figureCheck.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { checkDraft } from "./figureCheck.ts";
import type { Deal } from "./deal";

const fig = (id: string, pence: number) => ({ id, label: id, pence, display: "", sources: [] });

const deal = {
  client: "larkhall",
  offer: { kg_per_month: 1400, start: "2027-01-11", payment_days: 60, months: 12, price_fixed: true, reply_by: "2026-12-11" },
  alerts: [{ id: "phish.bluebell", severity: "red", title: "Bank details changed", detail: "", amount: fig("bluebell", 432400) }],
  verdict: { answer: "yes_only_if", conditions: [], figures: [fig("cash.low.with_deal", -1234500)] },
  series: { dates: [], without_deal: [], with_deal: [], low_point: { date: "2027-03-09", pence: -1234500, series: "with_deal" } },
  figures: [fig("balance.30nov", 2077962)],
} as unknown as Deal;

test("a good draft passes", () => {
  const draft =
    "Hi Maya, yes to Steamline, but only if we fix two things before 11 Dec. Please hold the Bluebell £4,324.00 " +
    "until we phone them. Cash dips to -£12,345 around 9 Mar (about £12k), so starting 11 January 2027 is tight. " +
    "Balance today is £20,779.62. Reply by 2026-12-11.";
  const r = checkDraft(draft, deal);
  assert.deepEqual(r.unmatched, []);
  assert.equal(r.ok, true);
  assert.ok(r.matched.includes("£4,324.00"));
});

test("an invented £9,999 is rejected", () => {
  const r = checkDraft("Yes, and you'll save £9,999 by 11 Dec.", deal);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unmatched, [{ text: "£9,999", kind: "money" }]);
});

test("a wrong date is rejected", () => {
  const r = checkDraft("Reply to Steamline by 14 Dec. The hold is £4,324.", deal);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unmatched, [{ text: "14 Dec", kind: "date" }]);
});

test("the replay draft passes against the committed deal.json", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = async (p: string) => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
  const replay = await read("../public/data/replay/draft.json");
  assert.equal(replay.replayed, true);
  assert.deepEqual(checkDraft(replay.draft, await read("../public/data/deal.json")).unmatched, []);
});

test("£k shorthand that does not round to a figure is rejected", () => {
  const r = checkDraft("You'd be about £15k short.", deal);
  assert.deepEqual(r.unmatched, [{ text: "£15k", kind: "money" }]);
});

test("£k shorthand with decimals keeps them (£4.3k ok, £4.9k rejected)", () => {
  assert.equal(checkDraft("Bluebell is £4.3k.", deal).ok, true);
  assert.deepEqual(checkDraft("Bluebell is £4.9k.", deal).unmatched, [{ text: "£4.9k", kind: "money" }]);
});
