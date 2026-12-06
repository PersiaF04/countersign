// Run: node --experimental-strip-types --test web/lib/caseStore.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { fileCaseStore } from "./caseStore.ts";
// @ts-ignore -- plain .mjs script, no types
import { render } from "../scripts/case-manifest.mjs";

const casesDir = new URL("../public/data/cases/", import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, casesDir), "utf8"));
const manifest = read("index.json");
const store = fileCaseStore(manifest, read);

test("lists the seven sample cases and nothing for another firm", () => {
  assert.equal(store.list("sample").length, 7);
  assert.deepEqual(store.list("other-firm"), []);
});

test("get returns the engine's file unchanged, only for its own firm", () => {
  const deal = JSON.parse(readFileSync(new URL("../public/data/deal.json", import.meta.url), "utf8"));
  assert.deepEqual(store.get("sample", "larkhall-deal-check")?.data, deal);
  assert.equal(store.get("other-firm", "larkhall-deal-check"), undefined);
});

test("rejects a manifest with an unknown schemaVersion", () => {
  assert.throws(() => fileCaseStore({ ...manifest, schemaVersion: 2 }, read), /schemaVersion 2/);
});

test("rejects a manifest entry whose file is missing", () => {
  const cases = [{ id: "x", firmId: "sample", file: "../nope.json", kind: "tax-check" }];
  assert.throws(() => fileCaseStore({ schemaVersion: 1, cases }, () => undefined), /no file \.\.\/nope\.json/);
});

test("lib/caseManifest.ts is in sync with cases/index.json", () => {
  const generated = readFileSync(new URL("./caseManifest.ts", import.meta.url), "utf8");
  assert.equal(generated, render(manifest), "run: node web/scripts/case-manifest.mjs");
});
