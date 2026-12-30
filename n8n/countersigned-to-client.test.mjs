// #580: the countersigned-to-client workflow answers with n8n's execution id from its Deliveries row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wf = JSON.parse(readFileSync(new URL("./countersigned-to-client.json", import.meta.url), "utf8"));
const node = (name) => {
  const n = wf.nodes.find((x) => x.name === name);
  assert.ok(n, `node "${name}" exists`);
  return n;
};

test("the Deliveries insert logs status, case, time, execution id and chat", () => {
  const log = node("Log delivered (placeholder Deliveries table)");
  assert.equal(log.parameters.operation, "insert");
  assert.equal(log.parameters.dataTableId.value, "Deliveries");
  const cols = log.parameters.columns.value;
  assert.equal(cols.status, "delivered");
  assert.equal(cols.case_id, "={{ $('Gate').item.json.case_id }}");
  assert.match(cols.at, /\$now/);
  assert.equal(cols.execution_id, "={{ $execution.id }}");
  assert.equal(cols.chat_id, "={{ $('Gate').item.json.chat_id }}");
});

test("the Deliveries row is the last node, so the webhook answers with it", () => {
  assert.equal(node("Decision in").parameters.responseMode, "lastNode");
  const outgoing = wf.connections["Log delivered (placeholder Deliveries table)"];
  assert.ok(!outgoing || outgoing.main.every((branch) => branch.length === 0));
});

test("the Telegram send reads the Gate's chat_id, never a fixed id", () => {
  const send = node("Send to the client's own chat");
  assert.equal(send.type, "n8n-nodes-base.telegram");
  const chatId = send.parameters.chatId;
  assert.match(chatId, /^=\{\{ (\$json|\$\('Gate'\)\.item\.json)\.chat_id \}\}$/);
  assert.doesNotMatch(chatId, /-?\d{5,}|@[A-Za-z]\w{3,}/);
  // $json here is the Gate's output, passed through the Deliver? check.
  assert.deepEqual(wf.connections.Gate.main[0].map((c) => c.node), ["Deliver?"]);
  assert.deepEqual(wf.connections["Deliver?"].main[0].map((c) => c.node), ["Send to the client's own chat"]);
});

test("the Decision in webhook uses the Countersign decisions header credential", () => {
  const hook = node("Decision in");
  assert.equal(hook.type, "n8n-nodes-base.webhook");
  assert.equal(hook.parameters.authentication, "headerAuth");
  assert.equal(hook.credentials.httpHeaderAuth.name, "Countersign decisions header");
});
