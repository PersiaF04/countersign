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

test("numeric UK dates (DD/MM/YYYY, D/M/YY, . and -) that match a case date pass", () => {
  const r = checkDraft("Reply by 11/12/2026, start 11.1.27, low point 09-03-2027 and 9/3/27.", deal);
  assert.deepEqual(r.unmatched, []);
  assert.deepEqual(r.matched, ["11/12/2026", "11.1.27", "09-03-2027", "9/3/27"]);
});

test("a wrong numeric date is reported as a date", () => {
  const r = checkDraft("Pay by 11/03/2027 or 3/11/27.", deal);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unmatched, [{ text: "11/03/2027", kind: "date" }, { text: "3/11/27", kind: "date" }]);
});

test("ambiguous numeric dates are read as UK DD/MM, not US MM/DD", () => {
  // 12/11/2026 is 12 Nov in the UK; the case date is 11 Dec, so it fails.
  assert.deepEqual(checkDraft("Reply by 12/11/2026.", deal).unmatched, [{ text: "12/11/2026", kind: "date" }]);
});

test("ordinal, month-first and weekday dates are checked", () => {
  const good = checkDraft("Reply by Friday 11th December 2026, start January 11, 2027, low on Tue, 9 Mar.", deal);
  assert.deepEqual(good.unmatched, []);
  assert.deepEqual(good.matched, ["11th December 2026", "January 11, 2027", "9 Mar"]);
  const bad = checkDraft("Reply by December 12th, or Monday 14th of December 2026.", deal);
  assert.deepEqual(bad.unmatched, [
    { text: "December 12th", kind: "date" },
    { text: "14th of December 2026", kind: "date" },
  ]);
});

test("plain years, ordinals and number words are not dates", () => {
  const r = checkDraft(
    "In 2026 a 3rd party took the 1st step; 3 decades of market 5 data, v1.2.3, 30-day terms, May 2027, 13/13/26.",
    deal,
  );
  assert.deepEqual(r, { ok: true, unmatched: [], matched: [] });
});

test("a date never swallows a quantity, the next date or a filename time", () => {
  assert.deepEqual(checkDraft("Reply by 11 Dec, 1400 kg/month works.", deal).matched, ["11 Dec"]);
  assert.deepEqual(checkDraft("Reply by 11 Dec. 2027-01-11 is the start.", deal).matched, ["11 Dec", "2027-01-11"]);
  const timed = { ...deal, alerts: [{ id: "x", title: "", detail: "calls/2026-12-03-19-12-00.txt" }] } as unknown as Deal;
  assert.deepEqual(checkDraft("Protect the deposit by 19 Dec.", timed).unmatched, [{ text: "19 Dec", kind: "date" }]);
});

test("an abbreviated month keeps its year, and both ends of a hyphenated range are checked", () => {
  assert.deepEqual(checkDraft("Reply by 11 Dec. 2027 please.", deal).unmatched, [{ text: "11 Dec. 2027", kind: "date" }]);
  assert.deepEqual(checkDraft("Term 11/01/2027-11/01/2028.", deal).unmatched, [{ text: "11/01/2028", kind: "date" }]);
  const r = checkDraft("Reply by 11 December. 2025 was quiet. Low on March 9. 2024 too.", deal);
  assert.deepEqual(r.unmatched, []);
  assert.deepEqual(r.matched, ["11 December", "March 9"]);
});
