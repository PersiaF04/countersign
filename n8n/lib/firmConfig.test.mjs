// #205: workflows take the firm name, reviewer and sign-off line from firm.json, not literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, loadFirm } from "../build.mjs";

const N8N = fileURLToPath(new URL("..", import.meta.url));
const FIXTURE = { name: "Test Practice", reviewers: [{ name: "Ada Reviewer", role: "reviewer" }], signOff: "Thanks, Ada" };

test("a fixture firm builds every workflow with its own names and none of the sample's", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "n8n-firm-")), path = join(tmp, "firm.json"), out = join(tmp, "out");
  writeFileSync(path, JSON.stringify(FIXTURE));
  const { errors, written } = await build({ dir: N8N, firm: loadFirm(path), out });
  assert.deepEqual(errors, []);
  assert.deepEqual(readdirSync(out).sort(), written.map((n) => `${n}.json`).sort());
  const text = Object.fromEntries(written.map((n) => [n, readFileSync(join(out, `${n}.json`), "utf8")]));
  for (const [name, json] of Object.entries(text)) assert.doesNotMatch(json, /Keane|Fiona|\bTom\b/, name);
  assert.match(text["whatsapp-agent"], /Ask Ada at Test Practice\./);
  assert.match(text["friday-roundup"], /"Ada approves"/);
  const code = (wf, node) => JSON.parse(text[wf]).nodes.find((n) => n.name === node).parameters.jsCode;
  assert.match(code("friday-roundup", "Build client summaries"), /"signOff":"Thanks, Ada"/);
  assert.match(code("injection-guard", "Check message"), /"reviewerFirst":"Ada"/);
  assert.match(code("receipt-chase", "Build chase message"), /"reviewer":"Ada Reviewer"/);
});

test("the sample firm builds the committed exports unchanged; a non-sample firm needs --out", async () => {
  assert.deepEqual((await build({ dir: N8N, check: true })).errors, []);
  const tmp = mkdtempSync(join(tmpdir(), "n8n-firm-")), path = join(tmp, "firm.json");
  writeFileSync(path, JSON.stringify(FIXTURE));
  assert.match((await build({ dir: N8N, check: true, firm: loadFirm(path) })).errors.join(), /--out/);
});
