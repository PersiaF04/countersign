// Health check, then each discovered n8n/testing/*.int.mjs (`export default async (runtime, t) => {}`) as a subtest.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { startRuntime, N8N_VERSION, PORT } from "./runtime.mjs";

const specs = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".int.mjs")).sort();

test(`n8n ${N8N_VERSION} runtime on port ${PORT}`, { timeout: 300_000 }, async (t) => {
  const runtime = await startRuntime();
  t.after(runtime.stop);
  await t.test("health", () => {
    assert.deepEqual(runtime.health, { status: "ok" });
    t.diagnostic(`n8n ${runtime.version} ${runtime.url} health ${JSON.stringify(runtime.health)}`);
  });
  for (const spec of specs) {
    const run = (await import(new URL(spec, import.meta.url))).default;
    await t.test(spec, (st) => run(runtime, st));
  }
});
