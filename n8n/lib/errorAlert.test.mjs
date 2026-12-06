import { test } from "node:test";
import assert from "node:assert/strict";
import { formatError, truncate, MAX_LEN } from "./errorAlert.mjs";

test("formats workflow: node failed — message", () => {
  const text = formatError({
    execution: { id: "1", lastNodeExecuted: "Get cases", error: { message: "connect ECONNREFUSED\n  at x" } },
    workflow: { id: "w", name: "Countersign: desk digest" },
  });
  assert.equal(text, "Countersign: desk digest: Get cases failed — connect ECONNREFUSED at x");
});

test("a huge stack is truncated to the bound", () => {
  const text = formatError({ execution: { lastNodeExecuted: "Code", error: { message: "boom ".repeat(5000) } }, workflow: { name: "W" } });
  assert.ok(text.length <= MAX_LEN);
  assert.ok(text.endsWith("…"));
  assert.ok(text.startsWith("W: Code failed — boom"));
  assert.equal(truncate("x".repeat(MAX_LEN)).length, MAX_LEN);
});

test("missing fields don't throw", () => {
  for (const input of [undefined, null, {}, "oops", 42, { execution: null }, { execution: { error: "plain string" } }, { workflow: {} }]) {
    const text = formatError(input);
    assert.equal(typeof text, "string");
    assert.ok(text.length > 0 && text.length <= MAX_LEN);
  }
  assert.equal(formatError({}), "Unknown workflow: unknown node failed — no error message");
  assert.match(formatError({ execution: { error: "plain string" } }), /— plain string$/);
});

test("a trigger failure keeps its error and node", () => {
  const text = formatError({ trigger: { mode: "trigger", error: { message: "Bad schedule", node: { name: "Every hour" } } }, workflow: { name: "W" } });
  assert.equal(text, "W: Every hour failed — Bad schedule");
});
