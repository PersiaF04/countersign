import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, caseLine, gbp } from "./digest.mjs";

const TODAY = "2026-12-07";
const row = (id, name, atRisk_pence, extra = {}) => ({
  id, kind: "check", client: { id, name }, title: `${name} check`, status: "needs-review",
  due: null, atRisk_pence, headline: `${name} headline`, question: null, alerts: [], url: `https://TEST_HOST/cases/${id}`, ...extra,
});
const rows = [
  row("larkhall", "Larkhall Coffee Roasters", 432400, { status: "on-hold", due: "2026-12-10" }),
  row("hughes", "Hughes Build & Renovate", 120000, { question: "Can you send the CIS statement?", due: "2026-12-04" }),
  row("marram", "Marram Stores", 0),
  row("pilgrim", "Pilgrim Bakes", 221720, { due: "2026-12-20" }),
  row("closed", "Closed Co", 999999, { status: "decided" }),
];

test("fixture rows give the right counts, total and top 3", () => {
  const d = buildDigest(rows, TODAY);
  assert.equal(d.open, 4);
  assert.equal(d.atRisk_pence, 432400 + 120000 + 221720);
  assert.ok(d.text.includes(`4 open cases, ${gbp(774120)} at risk`));
  assert.ok(d.text.includes("£7,741.20"));
  const top = d.text.split("\n").filter((l) => /^\d\. /.test(l));
  assert.equal(top.length, 3);
  assert.ok(top[0].startsWith("1. Larkhall Coffee Roasters — Larkhall Coffee Roasters headline · £4,324.00 · due 2026-12-10"));
  assert.ok(top[1].startsWith("2. Pilgrim Bakes"));
  assert.ok(top[2].startsWith("3. Hughes Build & Renovate"));
  assert.ok(!d.text.includes("Closed Co") && !d.text.includes("Marram"));
  assert.ok(d.text.includes("1. Larkhall Coffee Roasters") && d.text.includes("\n   https://TEST_HOST/cases/larkhall\n"));
});

test("empty queue gives a short all-clear text that still sends", () => {
  for (const input of [[], null, [row("x", "X", 500, { status: "decided" })]]) {
    const d = buildDigest(input, TODAY);
    assert.deepEqual([d.open, d.atRisk_pence], [0, 0]);
    assert.match(d.text, /all clear/);
    assert.ok(d.text.length < 80);
  }
});

test("a question row reads as waiting on client", () => {
  const line = caseLine(rows[1], TODAY);
  assert.match(line, /waiting on client/);
  assert.match(line, /due 2026-12-04 \(overdue\)/);
  assert.doesNotMatch(caseLine(rows[0], TODAY), /waiting on client/);
  assert.match(buildDigest(rows, TODAY).text, /1 waiting on client\./);
});

test("gbp formats integer pence", () => {
  assert.deepEqual([gbp(0), gbp(5), gbp(123456789), gbp(-2500)], ["£0.00", "£0.05", "£1,234,567.89", "-£25.00"]);
});
