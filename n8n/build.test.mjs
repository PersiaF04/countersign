import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/cases.json", import.meta.url)));
const code = (name) => ({ id: name, name, type: "n8n-nodes-base.code", parameters: { jsCode: "old" } });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "n8n-build-"));
  writeFileSync(join(dir, "age.mjs"),
    "export const ageDays = (c, now) => c.question_at ? Math.floor((Date.parse(now) - Date.parse(c.question_at)) / 864e5) : null;\n");
  writeFileSync(join(dir, "watch.binding.mjs"),
    'export default { "Age": { module: "age.mjs", adapter: "return $input.all().map((i) => ({ json: { age: ageDays(i.json, $now) } }));" } };\n');
  const raw = JSON.stringify({ name: "w", nodes: [code("Age")] }) + "\n";
  writeFileSync(join(dir, "watch.json"), JSON.stringify({ name: "w", nodes: [code("Age")] }, null, 2) + "\n");
  writeFileSync(join(dir, "other.json"), raw);
  return dir;
}

test("--check reports a stale export and leaves the file alone", async () => {
  const dir = setup(), before = readFileSync(join(dir, "watch.json"), "utf8");
  const { errors } = await build({ dir, check: true, legacy: [] });
  assert.match(errors.join("\n"), /watch\.json: stale export/);
  assert.equal(readFileSync(join(dir, "watch.json"), "utf8"), before);
});

test("--workflow rewrites only that export and the generated code runs on fixtures", async () => {
  const dir = setup(), other = readFileSync(join(dir, "other.json"), "utf8");
  const { written } = await build({ dir, workflow: "watch", legacy: ["other:Age"] });
  assert.deepEqual(written, ["watch"]);
  assert.equal(readFileSync(join(dir, "other.json"), "utf8"), other);
  const js = JSON.parse(readFileSync(join(dir, "watch.json"))).nodes[0].parameters.jsCode;
  const run = new Function("$input", "$now", js);
  const out = run({ all: () => fixture.cases.map((json) => ({ json })) }, fixture.now);
  assert.deepEqual(out.map((o) => o.json.age), [4, null, 15]);
  assert.deepEqual((await build({ dir, check: true, legacy: ["other:Age"] })).errors, []);
});

test("a new unmanaged Code node fails the check", async () => {
  const { errors } = await build({ dir: setup(), workflow: "other", check: true, legacy: [] });
  assert.deepEqual(errors, ["other:Age: unmanaged Code node"]);
});

test("the repo exports are current and every Code node is managed or inventoried", async () => {
  assert.deepEqual((await build({ dir: dirname(fileURLToPath(import.meta.url)), check: true })).errors, []);
});
