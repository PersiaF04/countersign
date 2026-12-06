// #215: the generated "Build reviewer message" node, run as n8n runs it, on 0, 1, 3 and 60 new catches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wf = JSON.parse(readFileSync(new URL("../nightly-watch.json", import.meta.url), "utf8"));
const js = wf.nodes.find((n) => n.name === "Build reviewer message").parameters.jsCode;
const AsyncFunction = (async () => {}).constructor;
const TODAY = "2026-12-06", $now = { setZone: () => ({ toISODate: () => TODAY }) };
// n8n splits a JSON array response into one item per element; an empty array gives one empty item.
const runNode = async (catches) => {
  const items = (catches.length ? catches : [{}]).map((json) => ({ json })), fn = new AsyncFunction("$input", "$now", js);
  return (await fn({ all: () => items }, $now)).map((i) => i.json);
};
const BATCH = `${TODAY}-abc12345`;
const c = (id, client, title, gbp, deadline, raised = TODAY, note = null) => ({ id, client, clientName: client.toUpperCase(), title,
  gbp, deadline, url: `https://TEST_HOST/cases/${client}`, pence: 1, firstSeen: "2026-12-01", raised, note, key: `${client}:${id}`, batch: BATCH });
const THREE = [
  c("vat.threshold", "jordan-lee", "Jordan passed the VAT threshold", "£91,300.00", "2026-11-30"),
  c("receipts.missing", "larkhall", "Receipts missing", "£1,234.50", null),
  c("assistant.contradicts:x", "ada", "Only Ada's assistant says so", null, null),
];
const NONE = [{ count: 0, message: null }];

test("no new catches, or only a stale batch from yesterday: no message, so nothing is sent", async () => {
  assert.deepEqual(await runNode([]), NONE);
  assert.deepEqual(await runNode([c("vat.threshold", "jordan-lee", "Old", "£1.00", null, "2026-12-05")]), NONE);
});

test("one catch: firm header, client, title, figure as written, deadline and case link", async () => {
  assert.deepEqual(await runNode(THREE.slice(0, 1)), [{ count: 1, batch: BATCH, ids: ["jordan-lee:vat.threshold"], message: [
    "Keane & Keith nightly watch: 1 new catch for Fiona to review before any client hears.",
    "1. JORDAN-LEE: Jordan passed the VAT threshold",
    "   £91,300.00 · deadline 2026-11-30",
    "   https://TEST_HOST/cases/jordan-lee",
  ].join("\n") }]);
});

test("a re-raised catch carries the engine's 'changed since' or 'not delivered' note", async () => {
  const [out] = await runNode([c("vat.threshold", "jordan-lee", "VAT", "£1.00", null, TODAY, "not delivered 2026-12-05")]);
  assert.ok(out.message.includes("   £1.00 · no deadline · not delivered 2026-12-05"));
});

// "Build delivery ack" runs after the Telegram node, which returns one item per message it sent.
const ackJs = wf.nodes.find((n) => n.name === "Build delivery ack").parameters.jsCode;
const runAck = async (built, sent) =>
  (await new AsyncFunction("$input", "$", ackJs)({ all: () => sent.map((json) => ({ json })) }, () => ({ all: () => built }))).map((i) => i.json);

test("the ack lists exactly the ids sent across every split message, and nothing when a send is missing or none was due", async () => {
  const many = Array.from({ length: 60 }, (_, i) => c(`k${i}`, `client-${i}`, "x".repeat(i === 7 ? 9000 : 80), "£5.00", null));
  const built = (await runNode(many)).map((json) => ({ json }));
  assert.ok(built.length > 1);
  assert.deepEqual(await runAck(built, built.map(() => ({ ok: true }))), [{ batch: BATCH, ids: many.map((x) => x.key) }]);
  assert.deepEqual(await runAck(built, built.slice(1).map(() => ({ ok: true }))), []);
  assert.deepEqual(await runAck([{ json: { count: 0, message: null } }], []), []);
  const post = wf.nodes.find((n) => n.name === "Post delivery ack").parameters;
  assert.deepEqual([post.method, post.url, wf.connections["Send new catches to TEST chat"].main[0][0].node],
    ["POST", "https://WATCH_ACK_URL/ack", "Build delivery ack"]);
});

test("three catches keep the engine's order and its figures, never recomputed from pence", async () => {
  const [out, ...rest] = await runNode(THREE);
  assert.deepEqual([out.count, rest.length], [3, 0]);
  const lines = out.message.split("\n");
  assert.match(lines[0], /3 new catches for Fiona/);
  assert.deepEqual(lines.filter((l) => /^\d\. /.test(l)), [
    "1. JORDAN-LEE: Jordan passed the VAT threshold", "2. LARKHALL: Receipts missing", "3. ADA: Only Ada's assistant says so",
  ]);
  assert.ok(lines.includes("   £1,234.50 · no deadline") && lines.includes("   no deadline") && !/£0\.01/.test(out.message));
});

test("a long first run splits between catches into Telegram-sized messages; a huge title keeps its figure and link", async () => {
  const many = Array.from({ length: 60 }, (_, i) => c(`k${i}`, `client-${i}`, "x".repeat(i === 7 ? 9000 : 80), "£5.00", "2026-12-31"));
  const out = await runNode(many);
  assert.ok(out.length > 1 && out.every((o) => o.count === 60 && o.message.length <= 4096));
  const all = out.map((o) => o.message).join("\n");
  assert.equal((all.match(/^\d+\. /gm) ?? []).length, 60);
  assert.equal((all.match(/https:\/\/TEST_HOST\/cases\//g) ?? []).length, 60);
  assert.match(all, /x…\n {3}£5\.00 · deadline 2026-12-31\n {3}https:\/\/TEST_HOST\/cases\/client-7\n/);
});

test("the workflow runs at 02:00 London, reads the WATCH_URL placeholder and sends only to the reviewer test chat", () => {
  const by = (t) => wf.nodes.filter((n) => n.type === `n8n-nodes-base.${t}`).map((n) => n.parameters);
  assert.deepEqual([by("scheduleTrigger")[0].rule.interval[0].expression, wf.settings.timezone], ["0 2 * * *", "Europe/London"]);
  assert.deepEqual([by("httpRequest")[0].url, by("telegram").map((p) => p.chatId), wf.active],
    ["https://WATCH_URL/new_catches.json", ["TEST_CHAT_ID"], false]);
});
