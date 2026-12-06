import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lowPoint, usualDip, gbp, breachMessage, seriesKey } from "./cashWatch.mjs";

const { series } = JSON.parse(readFileSync(new URL("../../web/public/data/deal.json", import.meta.url)));

test("known answer: the with-deal low point is -£9,104.81 on 2027-03-11", () => {
  assert.equal(seriesKey(series), "with_deal");
  assert.deepEqual(lowPoint(series, 30, "2027-02-20"), { value_pence: -910481, date: "2027-03-11" });
  assert.deepEqual(lowPoint(series, 400, "2026-12-01"), { value_pence: -910481, date: "2027-03-11" });
  assert.equal(gbp(-910481), "-£9,104.81");
});

test("breach message names the amount, date and reasons", () => {
  const low = lowPoint(series, 30, "2027-02-20");
  const text = breachMessage(low, { dip: usualDip(series), link: "https://example.test" });
  assert.match(text, /drops to -£9,104\.81 on 2027-03-11, below the £0\.00 floor/);
  assert.match(text, /Check it in the app: https:\/\/example\.test$/);
});

test("no breach: the next 30 days from 5 Dec stay above the floor and the usual dip", () => {
  const low = lowPoint(series, 30, "2026-12-05");
  assert.equal(low.value_pence, 1730523);
  assert.equal(breachMessage(low, { dip: usualDip(series) }), null);
});

test("empty or past windows return null and send nothing", () => {
  assert.equal(lowPoint(series, 30, "2028-01-01"), null);
  assert.equal(lowPoint({ dates: [], without_deal: [] }, 30, "2026-12-01"), null);
  assert.equal(breachMessage(null), null);
});

test("falls back to without_deal and formats pence exactly", () => {
  const s = { dates: ["2026-12-01", "2026-12-02", "2026-12-03"], without_deal: [500, -1, 20] };
  assert.deepEqual(lowPoint(s, 2, "2026-12-01"), { value_pence: -1, date: "2026-12-02" });
  assert.deepEqual(lowPoint(s, 1, "2026-12-03"), { value_pence: 20, date: "2026-12-03" });
  assert.equal(gbp(123456789), "£1,234,567.89");
  assert.equal(gbp(5), "£0.05");
});
