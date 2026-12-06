import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadedCase } from "../app/api/cases/caseJson";
import { CASES } from "./cases";
import { DECISION_KINDS, kindOf, list } from "./decisionLog";
import { firm } from "./firm";

describe("decision kind (#456)", () => {
  it("reads an old entry without a kind as an answer", () => {
    expect(kindOf({})).toBe("answer");
    expect(kindOf({ kind: "answer" })).toBe("answer");
  });

  it("keeps catch.resolved and bank_change.released and knows only the three kinds", () => {
    expect(kindOf({ kind: "catch.resolved" })).toBe("catch.resolved");
    expect(kindOf({ kind: "bank_change.released" })).toBe("bank_change.released");
    expect(kindOf({ kind: "send" })).toBe("answer");
    expect(DECISION_KINDS).toEqual(["answer", "catch.resolved", "bank_change.released"]);
  });
});

describe("decision log scope (#510)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps a real firm's KV log under its own key, even when its id matches the demo's key prefix", async () => {
    const dir = mkdtempSync(join(tmpdir(), "firm-"));
    writeFileSync(join(dir, "firm.json"), JSON.stringify({ schemaVersion: 1, id: "larkhall" }));
    const keys: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      keys.push(JSON.parse(String(init.body))[1]);
      return new Response(JSON.stringify({ result: [] }));
    }));
    vi.stubEnv("KV_REST_API_URL", "https://kv.test");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    vi.stubEnv("COUNTERSIGN_FIRM", join(dir, "firm.json"));
    await list(); // auth off: the open demo's log, whatever COUNTERSIGN_FIRM says
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    await list();
    expect(keys).toEqual(["larkhall:decisions", "firm:larkhall:decisions"]);
  });

  it("treats a copy of the sample firm's config as the sample firm: its bundled cases and its log", async () => {
    const dir = mkdtempSync(join(tmpdir(), "firm-"));
    writeFileSync(join(dir, "firm.json"), JSON.stringify(firm));
    vi.stubEnv("COUNTERSIGN_FIRM", join(dir, "firm.json"));
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    expect(loadedCase(CASES[0].id)).toBe(CASES[0]);
    const ring = (globalThis as { __decisionRing?: object[] }).__decisionRing!;
    ring.unshift({ item: "deal", action: "hold", by: "Fiona", note: "", at: "2026-12-06T09:00:00.000Z", persisted: false, via: null, id: null });
    expect((await list()).decisions).toContainEqual(ring[0]);
    ring.shift();
  });
});
