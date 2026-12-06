import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, INVENTORY } from "./build.mjs";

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
  const { errors } = await build({ dir, check: true, inventory: [] });
  assert.match(errors.join("\n"), /watch\.json: stale export/);
  assert.equal(readFileSync(join(dir, "watch.json"), "utf8"), before);
});

test("--workflow rewrites only that export and the generated code runs on fixtures", async () => {
  const dir = setup(), other = readFileSync(join(dir, "other.json"), "utf8");
  const { written } = await build({ dir, workflow: "watch", inventory: ["other:Age"] });
  assert.deepEqual(written, ["watch"]);
  assert.equal(readFileSync(join(dir, "other.json"), "utf8"), other);
  const js = JSON.parse(readFileSync(join(dir, "watch.json"))).nodes[0].parameters.jsCode;
  const run = new Function("$input", "$now", js);
  const out = run({ all: () => fixture.cases.map((json) => ({ json })) }, fixture.now);
  assert.deepEqual(out.map((o) => o.json.age), [4, null, 15]);
  assert.deepEqual((await build({ dir, check: true, inventory: ["other:Age"] })).errors, []);
});

test("a new unmanaged Code node fails the check", async () => {
  const { errors } = await build({ dir: setup(), workflow: "other", check: true, inventory: [] });
  assert.deepEqual(errors, ["other:Age: unmanaged Code node"]);
});

test("binding a node retires it from the effective LEGACY list without editing the inventory", async () => {
  const dir = setup(), inventory = ["watch:Age", "other:Age"];
  assert.deepEqual((await build({ dir, inventory })).legacy, ["other:Age"]);
  writeFileSync(join(dir, "other.binding.mjs"), readFileSync(join(dir, "watch.binding.mjs")));
  const after = await build({ dir, inventory });
  assert.deepEqual([after.errors, after.legacy], [[], []]);
});

test("app /api calls get the service-token credential, third-party calls don't (#417)", async () => {
  const dir = setup();
  const http = (name, url, extra = {}) => ({ id: name, name, type: "n8n-nodes-base.httpRequest",
    parameters: { url, ...extra } });
  writeFileSync(join(dir, "other.json"), JSON.stringify({ name: "o", nodes: [
    code("Age"),
    http("Send to intake", "https://larkhall-deal-check.vercel.app/api/intake",
      { sendHeaders: true, headerParameters: { parameters: [{ name: "Authorization", value: "=Bearer hand-set" }] } }),
    http("Get cases", "https://COUNTERSIGN_BASE_URL/api/cases"),
    http("Ask the model", "https://api.anthropic.com/v1/messages"),
    http("Public data", "https://larkhall-deal-check.vercel.app/data/deal.json"),
  ] }, null, 2) + "\n");
  const { written } = await build({ dir, workflow: "other", inventory: ["other:Age"] });
  assert.deepEqual(written, ["other"]);
  const nodes = Object.fromEntries(JSON.parse(readFileSync(join(dir, "other.json"))).nodes.map((n) => [n.name, n]));
  for (const name of ["Send to intake", "Get cases"]) {
    assert.equal(nodes[name].parameters.authentication, "genericCredentialType", name);
    assert.equal(nodes[name].parameters.genericAuthType, "httpHeaderAuth", name);
    assert.equal(nodes[name].credentials.httpHeaderAuth.name, "Countersign service token", name);
  }
  assert.equal(nodes["Send to intake"].parameters.sendHeaders, undefined); // the hand-set header is gone
  assert.equal(nodes["Ask the model"].parameters.authentication, undefined); // third-party API untouched
  assert.equal(nodes["Public data"].parameters.authentication, undefined); // /data isn't a guarded route
});

test("the repo exports are current and the effective LEGACY list only shrinks", async () => {
  const { errors, legacy } = await build({ dir: dirname(fileURLToPath(import.meta.url)), check: true });
  assert.deepEqual(errors, []);
  assert.ok(Object.isFrozen(INVENTORY) && INVENTORY.length <= 9);
  assert.ok(legacy.every((key) => INVENTORY.includes(key)) && legacy.length <= INVENTORY.length);
});

test("synthetic delivery and activity fixtures state provenance and the contract fields", () => {
  const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}.json`, import.meta.url)));
  const fields = { delivery: ["id", "case_id", "client_id", "text", "approved_by", "approved_at", "to"],
    activity: ["id", "workflow", "action", "at", "case_url", "execution_url"] };
  for (const [name, keys] of Object.entries(fields)) {
    const data = load(name);
    assert.match(data.provenance, /^Synthetic/);
    assert.ok(data.records.length > 0 && data.records.every((r) => keys.every((k) => k in r)));
  }
});

test("decision-log maps every decision-log column the app sends", () => {
  const w = JSON.parse(readFileSync(new URL("./decision-log.json", import.meta.url)));
  const cols = w.nodes.find((n) => n.name === "Decisions log").parameters.columns.value;
  for (const key of ["item", "action", "by", "note", "at", "kind", "signed_on", "delivery_state", "delivery_reason"])
    assert.ok(cols[key], `Decisions log is missing the ${key} column`);
});
