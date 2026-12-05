import { test } from "node:test";
import assert from "node:assert/strict";
import { vatDue, nudgeFor, NUDGE_DAYS } from "./vatDeadline.mjs";

test("known answer: period end 2026-11-30 is due 2027-01-07", () => {
  assert.equal(vatDue("2026-11-30"), "2027-01-07");
});

test("month-end periods map to the next month-end, then +7 days", () => {
  assert.equal(vatDue("2026-01-31"), "2026-03-07");
  assert.equal(vatDue("2027-02-28"), "2027-04-07");
  assert.equal(vatDue("2026-03-31"), "2026-05-07");
  assert.equal(vatDue("2026-12-31"), "2027-02-07");
});

test("mid-month period ends keep the day, clamped to month length", () => {
  assert.equal(vatDue("2026-06-15"), "2026-07-22");
  assert.equal(vatDue("2027-01-30"), "2027-03-07");
});

test("rejects malformed or impossible dates", () => {
  assert.throws(() => vatDue("2026-02-30"));
  assert.throws(() => vatDue("30/11/2026"));
  assert.throws(() => nudgeFor("2026-12-24", "nope"));
});

test("nudges on exactly 14, 7 and 2 days left", () => {
  assert.deepEqual(NUDGE_DAYS, [14, 7, 2]);
  assert.deepEqual(nudgeFor("2026-12-24", "2027-01-07"), { daysLeft: 14, nudge: true });
  assert.deepEqual(nudgeFor("2026-12-31", "2027-01-07"), { daysLeft: 7, nudge: true });
  assert.deepEqual(nudgeFor("2027-01-05", "2027-01-07"), { daysLeft: 2, nudge: true });
});

test("exact-day, not <=: days between thresholds and after due do not nudge", () => {
  for (const [today, left] of [["2026-12-23", 15], ["2026-12-25", 13], ["2027-01-01", 6], ["2027-01-06", 1], ["2027-01-07", 0], ["2027-01-08", -1]]) {
    assert.deepEqual(nudgeFor(today, "2027-01-07"), { daysLeft: left, nudge: false });
  }
});

test("daysLeft is whole days across a BST change", () => {
  assert.deepEqual(nudgeFor("2027-03-24", "2027-04-07"), { daysLeft: 14, nudge: true });
});
