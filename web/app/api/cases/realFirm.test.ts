import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { firmCases } from "./caseJson";

const DEAL = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "deal.json"), "utf8"));

describe("a real firm's cases (#532)", () => {
  let dir: string | undefined;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it.each(["", ":memory:"])("are read again on every call, so a rerun's figures show (COUNTERSIGN_DB=%j)", (db) => {
    dir = mkdtempSync(path.join(tmpdir(), "cs-firm-b-"));
    const out = path.join(dir, "out");
    mkdirSync(path.join(out, "cases"), { recursive: true });
    writeFileSync(path.join(dir, "firm.json"), JSON.stringify({ schemaVersion: 1, id: "firm-b" }));
    writeFileSync(path.join(out, "cases", "index.json"), JSON.stringify({
      schemaVersion: 1, cases: [{ id: "deal", firmId: "firm-b", file: "../deal.json", kind: "deal-check" }],
    }));
    const run = (title: string) => writeFileSync(path.join(out, "deal.json"), JSON.stringify({ ...DEAL, title }));
    vi.stubEnv("COUNTERSIGN_FIRM", path.join(dir, "firm.json"));
    vi.stubEnv("COUNTERSIGN_OUT", out);
    vi.stubEnv("COUNTERSIGN_DB", db);

    run("First run");
    expect(JSON.stringify(firmCases(false))).toContain("First run");
    run("Second run");
    expect(JSON.stringify(firmCases(false))).toContain("Second run");
  });
});
