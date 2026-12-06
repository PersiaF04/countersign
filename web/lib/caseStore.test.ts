// Run: node --experimental-strip-types --test web/lib/caseStore.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { fileCaseStore } from "./caseStore.ts";
// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { caseStoreFromEnv, openDb, sqliteCaseStore } from "./caseStoreSqlite.ts";
// @ts-ignore -- plain .mjs script, no types
import { render } from "../scripts/case-manifest.mjs";

const casesDir = new URL("../public/data/cases/", import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, casesDir), "utf8"));
const manifest = read("index.json");
const store = fileCaseStore(manifest, read);
// The port's contract runs against every adapter (#339).
const adapters = {
  file: store,
  sqlite: caseStoreFromEnv(store, "sample", ":memory:"),
};

for (const [name, s] of Object.entries(adapters)) {
  test(`${name}: lists the seven sample cases in manifest order and nothing for another firm`, () => {
    assert.deepEqual(s.list("sample").map((c) => c.id), store.list("sample").map((c) => c.id));
    assert.equal(s.list("sample").length, 7);
    assert.deepEqual(s.list("other-firm"), []);
  });

  test(`${name}: get returns the engine's file unchanged, only for its own firm`, () => {
    const deal = JSON.parse(readFileSync(new URL("../public/data/deal.json", import.meta.url), "utf8"));
    assert.deepEqual(s.get("sample", "larkhall-deal-check")?.data, deal);
    assert.equal(s.get("other-firm", "larkhall-deal-check"), undefined);
  });
}

test("sqlite: sync replaces one firm's cases and leaves other firms alone", () => {
  const s = sqliteCaseStore(openDb(":memory:"));
  const one = store.list("sample")[0];
  s.sync("sample", store.list("sample"));
  s.sync("other", [{ ...one, firmId: "other" }]);
  s.sync("sample", [one]);
  assert.deepEqual(s.list("sample"), [one]);
  assert.deepEqual(s.list("other").map((c) => c.firmId), ["other"]);
  assert.throws(() => s.sync("sample", [one, one]), /UNIQUE/);
  assert.deepEqual(s.list("sample"), [one], "a failed sync rolls back");
});

test("sqlite: a file DB is created owner-only and reopens with its cases", () => {
  const path = join(mkdtempSync(join(tmpdir(), "cs-")), "countersign.db");
  caseStoreFromEnv(store, "sample", path);
  if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o077, 0);
  assert.equal(sqliteCaseStore(openDb(path)).list("sample").length, 7);
});

test("without COUNTERSIGN_DB the file store is used unchanged", () => {
  assert.equal(caseStoreFromEnv(store, "sample", ""), store);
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
