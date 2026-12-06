import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildChase, missingFrom, gbp } from "./receiptChase.mjs";

const receipts = JSON.parse(readFileSync(new URL("../../web/public/data/receipts.json", import.meta.url)));

test("known answer: receipts.json chases 4 receipts totalling £403.20", () => {
  const chase = buildChase(missingFrom(receipts), { from: "Fiona" });
  assert.equal(chase.count, 4);
  assert.equal(chase.total_pence, 40320);
  assert.equal(gbp(chase.total_pence), "£403.20");
  assert.match(chase.text, /^Hi Maya,\n\nWe still need 4 receipts for these payments \(£403\.20 in total\):/);
  assert.match(chase.text, /- £84\.00 on 3 Oct \(LONDON DIRECT ONLINE\)/);
  assert.match(chase.text, /- £92\.40 on 18 Nov \(SOUTH LONDON PRINT HUB\)/);
  assert.match(chase.text, /Thank you, Fiona$/);
});

test("an empty list builds no message", () => {
  assert.deepEqual(buildChase([]), { text: "", count: 0, total_pence: 0 });
  assert.deepEqual(buildChase(missingFrom({ items: [{ status: "ready" }] })), { text: "", count: 0, total_pence: 0 });
});

test("a non-receipts body is not read as an empty list", () => {
  assert.equal(missingFrom({ error: "not found" }), null);
});

test("one receipt reads in the singular without a supplier", () => {
  const { text } = buildChase([{ date: "2026-11-01", pence: 5 }], { to: "Sam" });
  assert.match(text, /^Hi Sam,\n\nWe still need 1 receipt for these payments \(£0\.05 in total\):\n- £0\.05 on 1 Nov\n/);
});
