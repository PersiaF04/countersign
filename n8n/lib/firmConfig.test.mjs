// #205: workflows take the firm name, reviewer and sign-off line from firm.json, not literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, loadFirm } from "../build.mjs";

const N8N = fileURLToPath(new URL("..", import.meta.url));
const AsyncFunction = (async () => {}).constructor;
// Runs the WhatsApp reply for a number that is not set up, which names the reviewer and the firm.
const notSetUp = async (file) => {
  const js = JSON.parse(readFileSync(file, "utf8")).nodes.find((n) => n.name === "Build reply").parameters.jsCode;
  const [out] = await new AsyncFunction("$input", "$", js)({ first: () => ({ json: {} }) }, () => ({ first: () => ({ json: { ok: false } }) }));
  return out.json.twiml;
};
const FIXTURE = { name: "Test Practice", reviewers: [{ name: "Ada Reviewer", role: "reviewer" }], signOff: "Thanks, Ada" };

test("a fixture firm builds every workflow with its own names and none of the sample's", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "n8n-firm-")), path = join(tmp, "firm.json"), out = join(tmp, "out");
  writeFileSync(path, JSON.stringify(FIXTURE));
  const { errors, written } = await build({ dir: N8N, firm: loadFirm(path), out });
  assert.deepEqual(errors, []);
  assert.deepEqual(readdirSync(out).sort(), written.map((n) => `${n}.json`).sort());
  const text = Object.fromEntries(written.map((n) => [n, readFileSync(join(out, `${n}.json`), "utf8")]));
  for (const [name, json] of Object.entries(text)) assert.doesNotMatch(json, /Keane|Fiona|\bTom\b/, name);
  assert.match(await notSetUp(join(out, "whatsapp-agent.json")), /Ask Ada at Test Practice\./);
  assert.match(text["friday-roundup"], /"Ada approves"/);
  const code = (wf, node) => JSON.parse(text[wf]).nodes.find((n) => n.name === node).parameters.jsCode;
  assert.match(code("friday-roundup", "Build client summaries"), /"signOff":"Thanks, Ada"/);
  assert.match(code("injection-guard", "Check message"), /"reviewerFirst":"Ada"/);
  assert.match(code("receipt-chase", "Build chase message"), /"reviewer":"Ada Reviewer"/);
});

test("quotes in firm names keep every Code node parseable", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "n8n-firm-")), path = join(tmp, "firm.json"), out = join(tmp, "out");
  writeFileSync(path, JSON.stringify({ ...FIXTURE, name: "O'Neill \"&\" `Co` ${x}", reviewers: [{ name: "Ada O'Neill", role: "reviewer" }] }));
  const { errors, written } = await build({ dir: N8N, firm: loadFirm(path), out });
  assert.deepEqual(errors, []);
  const parses = (js) => { try { new AsyncFunction(js); return true; } catch { return false; } };
  const codes = (file) => JSON.parse(readFileSync(file, "utf8")).nodes.filter((x) => x.parameters?.jsCode).map((x) => [x.name, x.parameters.jsCode]);
  for (const n of written) {
    const before = codes(join(N8N, `${n}.json`)), after = codes(join(out, `${n}.json`));
    after.forEach(([node, js], i) => assert.equal(parses(js), parses(before[i][1]), `${n}:${node}`));
  }
  assert.match(await notSetUp(join(out, "whatsapp-agent.json")), /Ask Ada at O'Neill "&amp;" `Co` \$\{x\}\./);
});

test("the sample firm builds the committed exports unchanged and its names are still in them", async () => {
  assert.deepEqual((await build({ dir: N8N, check: true })).errors, []);
  const all = readdirSync(N8N).filter((f) => f.endsWith(".json")).map((f) => readFileSync(join(N8N, f), "utf8")).join("\n");
  const sample = loadFirm();
  for (const v of [sample.name, sample.reviewerFirst, sample.signOff]) assert.ok(all.includes(v), `${v} missing: re-render the exports`);
});

test("a non-sample firm needs --out, and --out cannot be the source folder", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "n8n-firm-")), path = join(tmp, "firm.json");
  writeFileSync(path, JSON.stringify(FIXTURE));
  assert.match((await build({ dir: N8N, check: true, firm: loadFirm(path) })).errors.join(), /--out/);
  assert.match((await build({ dir: N8N, firm: loadFirm(path), out: N8N })).errors.join(), /source folder/);
  assert.throws(() => loadFirm(join(N8N, "fixtures", "cases.json")), /reviewer/);
});
