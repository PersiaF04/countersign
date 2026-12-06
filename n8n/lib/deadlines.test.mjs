import { test } from "node:test";
import assert from "node:assert/strict";
import { isPastDue, overdueQuestions, watchMessage } from "./deadlines.mjs";

const NOW = "2026-12-07T10:00:00Z";
const row = (id, question, due, extra = {}) => ({
  id, client: { id, name: `${id} Ltd` }, status: "needs-review", question, due, url: `https://TEST_HOST/cases/${id}`, ...extra,
});

test("a row with question:null never appears", () => {
  assert.deepEqual(overdueQuestions([row("a", null, "2026-11-01"), row("b", null, null), row("c", "   ", null)], NOW), []);
});

test("a question with a past due appears with its url", () => {
  const list = overdueQuestions([row("hughes", "Send the CIS statement?", "2026-12-04")], NOW);
  assert.deepEqual(list, [{ client: "hughes Ltd", question: "Send the CIS statement?", caseUrl: "https://TEST_HOST/cases/hughes", due: "2026-12-04" }]);
  assert.match(watchMessage(list), /https:\/\/TEST_HOST\/cases\/hughes/);
});

test("future due is skipped, missing due counts as overdue", () => {
  const list = overdueQuestions([
    row("future", "Q?", "2026-12-20"),
    row("today", "Q?", "2026-12-07"),
    row("nodue", "Q?", null),
    row("done", "Q?", "2026-11-01", { status: "decided" }),
  ], NOW);
  assert.deepEqual(list.map((q) => q.client), ["nodue Ltd"]);
  assert.match(watchMessage(list), /no due date/);
});

test("isPastDue handles timestamps and bad input", () => {
  assert.equal(isPastDue("2026-12-07T09:59:59Z", NOW), true);
  assert.equal(isPastDue("2026-12-07T10:00:01Z", NOW), false);
  assert.equal(isPastDue("not a date", NOW), true);
});

test("watchMessage is null for nothing and one message for many", () => {
  assert.equal(watchMessage([]), null);
  assert.equal(watchMessage(undefined), null);
  const msg = watchMessage([{ client: "A", question: "a?", caseUrl: null, due: "2026-12-01" }, { client: "B", question: "b?", caseUrl: "u", due: null }]);
  assert.ok(msg.startsWith("2 client questions are past due:"));
});
