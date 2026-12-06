import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSummary, groupByClient, weekSignedItems } from "./roundup.mjs";

const larkhall = { id: "larkhall", name: "Larkhall Coffee Roasters", contact: "Maya Fernandes" };
const hughes = { id: "hughes", name: "Hughes Build & Renovate", contact: "Sam Hughes" };

test("items without text are dropped", () => {
  const s = buildSummary(larkhall, [
    { client: larkhall, item: "q1", text: "Stall float (change tin), not spent" },
    { client: larkhall, item: "q2" },
    { client: larkhall, item: "q3", text: "   " },
  ]);
  assert.equal(s.count, 1);
  assert.ok(!s.message.includes("q2"));
  assert.equal(buildSummary(larkhall, [{ client: larkhall, item: "q2" }]), null);
});

test("two clients give two summaries", () => {
  const groups = groupByClient([
    { client: larkhall, text: "A" },
    { client: hughes, text: "B" },
    { client: larkhall, text: "C" },
    { text: "no client" },
  ]);
  assert.deepEqual(groups.map((g) => g.client.id), ["larkhall", "hughes"]);
  const summaries = groups.map((g) => buildSummary(g.client, g.items));
  assert.equal(summaries.length, 2);
  assert.deepEqual(summaries.map((s) => s.count), [2, 1]);
  assert.ok(summaries[1].message.startsWith("Hi Sam Hughes,"));
  assert.deepEqual(summaries.map((s) => s.chat_id), ["TEST_CLIENT_CHAT_ID", "TEST_CLIENT_CHAT_ID"]);
  assert.equal(buildSummary({ ...hughes, test_chat_id: "TEST_HUGHES_CHAT_ID" }, [{ text: "B" }]).chat_id, "TEST_HUGHES_CHAT_ID");
});

test("signed text appears verbatim", () => {
  const text = "Brixmoor payments stay on hold until the new bank details are confirmed by phone (£1,200.00 example).";
  const s = buildSummary(hughes, [{ client: hughes, text }]);
  assert.ok(s.message.includes(`- ${text}\n`));
});

test("weekSignedItems keeps only this week's approves with text", () => {
  const rows = [
    { action: 'approve', text: 'CIS return ready to file', at: '2026-12-04T10:00:00Z', client_id: 'hughes', case_id: 'hughes-cis-check' },
    { action: 'approve', text: 'old item', at: '2026-11-20T10:00:00Z', client_id: 'hughes' },
    { action: 'edit', text: 'edited, not signed', at: '2026-12-04T10:00:00Z', client_id: 'hughes' },
    { action: 'approve', at: '2026-12-04T10:00:00Z', client_id: 'hughes' },
    { action: 'approve', text: 'boundary: exactly 7 days out is excluded', at: '2026-11-28T16:00:00Z', client_id: 'larkhall' },
    { action: 'approve', text: 'inside the window', at: '2026-11-28T16:00:01Z', client_id: 'larkhall' },
  ];
  const items = weekSignedItems(rows, '2026-12-05T16:00:00Z');
  assert.equal(items.length, 2);
  assert.equal(items[0].client.id, 'hughes');
  assert.equal(items[0].item, 'hughes-cis-check');
  assert.equal(items[1].client.id, 'larkhall');
});