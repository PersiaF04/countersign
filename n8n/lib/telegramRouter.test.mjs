// #280: the Telegram router calls its sub-workflows by id, every $('node') reference resolves, and only
// allow-listed chats get anything but one fixed line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build, loadIds } from "../build.mjs";

const N8N = fileURLToPath(new URL("..", import.meta.url));
const exports = readdirSync(N8N).filter((f) => f.endsWith(".json") && f !== "ids.json")
  .map((f) => [f, JSON.parse(readFileSync(join(N8N, f), "utf8"))]);
const wf = (name) => exports.find(([f]) => f === `${name}.json`)[1];

test("sub-workflows are called by an id from n8n/ids.json, and a call by name fails the check", async () => {
  const ids = loadIds(), calls = wf("telegram-agent").nodes.filter((n) => n.type === "n8n-nodes-base.executeWorkflow");
  assert.deepEqual(calls.map((n) => n.parameters.workflowId),
    [{ __rl: true, value: ids["receipt-dropoff"], mode: "id" }, { __rl: true, value: ids["fiona-commands"], mode: "id" }]);
  assert.ok(Object.values(ids).every((v) => /^[A-Z_]+_WORKFLOW_ID$/.test(v)), "ids.json holds placeholders only");

  const dir = mkdtempSync(join(tmpdir(), "n8n-ids-"));
  const node = { name: "Run sub", type: "n8n-nodes-base.executeWorkflow", parameters: { workflowId: { __rl: true, value: "Sub", mode: "name" } } };
  writeFileSync(join(dir, "router.json"), JSON.stringify({ name: "r", nodes: [node] }));
  writeFileSync(join(dir, "router.binding.mjs"), 'export const calls = { "Run sub": "sub" }; export default {};\n');
  const real = { sub: "AbC123" };
  assert.match((await build({ dir, check: true, ids: real, out: join(dir, "out") })).errors.join(), /Run sub: sub-workflow called by name/);
  assert.match((await build({ dir, ids: real })).errors.join(), /--out/);
  await build({ dir, ids: real, out: join(dir, "out") });
  const built = JSON.parse(readFileSync(join(dir, "out", "router.json"), "utf8")).nodes[0].parameters.workflowId;
  assert.deepEqual(built, { __rl: true, value: "AbC123", mode: "id" });
  assert.match((await build({ dir, check: true, ids: {}, out: join(dir, "out") })).errors.join(), /no sub-workflow id/);
});

test("every $('<node name>') reference in every export names a node in that workflow", () => {
  let count = 0;
  for (const [file, w] of exports) {
    const names = new Set(w.nodes.map((n) => n.name));
    const walk = (v) => {
      if (typeof v === "string") for (const [, , ref] of v.matchAll(/\$\(\s*(['"`])((?:(?!\1).)*)\1\s*\)/g)) {
        count++;
        assert.ok(names.has(ref), `${file}: $('${ref}') names no node`);
      } else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(w.nodes);
  }
  assert.ok(count > 10, `only ${count} references found`);
});

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = async (name, node, input, vars, env = {}) => {
  const js = wf(name).nodes.find((n) => n.name === node).parameters.jsCode;
  const $env = new Proxy(env, { get: (t, k) => { if (env.blocked) throw new Error("access to env vars denied"); return t[k]; } });
  return (await new AsyncFunction("$input", "$vars", "$env", js)({ first: () => ({ json: input }) }, vars, $env))[0].json;
};

test("Telegram gate: allow-listed chats pass through, every other chat gets one fixed line", async () => {
  const msg = { chatId: 42, text: "can I take it?", asksDeal: true, hasDoc: false };
  assert.deepEqual(await run("telegram-agent", "Check allow-list", msg, { ALLOWED_CHAT_IDS: "7, 42" }), { ...msg, allowed: true });
  const out = await run("telegram-agent", "Check allow-list", msg, {}, { ALLOWED_CHAT_IDS: "7" });
  assert.deepEqual(out, { chatId: 42, allowed: false, text: "This bot only answers its firm's reviewers." });
  assert.equal((await run("telegram-agent", "Check allow-list", msg, {}, { ALLOWED_CHAT_IDS: "42" })).allowed, true);
  assert.equal((await run("telegram-agent", "Check allow-list", msg, {}, { blocked: true })).allowed, false);
  assert.equal((await run("telegram-agent", "Check allow-list", { ...msg, chatId: "TEST_CHAT_ID" }, {}, { blocked: true })).allowed, true);

  const t = wf("telegram-agent"), next = (n) => t.connections[n].main.map((out) => out.map((c) => c.node));
  assert.deepEqual(next("Read message"), [["Check allow-list"]]);
  assert.deepEqual(next("Check allow-list"), [["Allowed chat?"]]);
  assert.deepEqual(next("Allowed chat?"), [["Receipt photo/doc?"], ["Not a reviewer"]]);
  assert.equal(t.connections["Not a reviewer"], undefined, "an unknown chat gets nothing after the fixed line");
  assert.equal(t.nodes.find((n) => n.name === "Not a reviewer").parameters.text, "={{ $json.text }}");

  const cmd = { chatId: 42, text: "/queue" };
  assert.equal((await run("fiona-commands", "Parse command & allow-list", cmd, { ALLOWED_CHAT_IDS: "42" })).handled, true);
  assert.equal((await run("fiona-commands", "Parse command & allow-list", cmd, { ALLOWED_CHAT_IDS: "7" })).handled, false);
});

// #288: a command reply is sent once. Walk from *Run bot command* through the sub-workflow it calls and count the
// Telegram send nodes reachable (a file download is not a send).
test("each Telegram command path reaches exactly one Telegram send node", async () => {
  const { calls } = await import("../telegram-agent.binding.mjs");
  const sends = (name, from, seen = new Set()) => {
    const w = wf(name), node = w.nodes.find((n) => n.name === from), key = `${name}:${from}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const here = node.type === "n8n-nodes-base.telegram" && node.parameters.resource !== "file" ? [key] : [];
    const trigger = calls[from] && wf(calls[from]).nodes.find((n) => n.type === "n8n-nodes-base.executeWorkflowTrigger");
    const sub = trigger ? sends(calls[from], trigger.name, seen) : [];
    const next = (w.connections[from]?.main ?? []).flat().flatMap((c) => sends(name, c.node, seen));
    return [...here, ...sub, ...next];
  };
  assert.deepEqual(wf("telegram-agent").connections["Bot command?"].main[0].map((c) => c.node), ["Run bot command"]);
  for (const text of ["/queue", "/case larkhall", "/held"]) {
    const parsed = await run("fiona-commands", "Parse command & allow-list", { chatId: 42, text }, { ALLOWED_CHAT_IDS: "42" });
    assert.equal(parsed.handled, true, text);
    assert.deepEqual(sends("telegram-agent", "Run bot command"), ["telegram-agent:Send command reply"], text);
  }
});
