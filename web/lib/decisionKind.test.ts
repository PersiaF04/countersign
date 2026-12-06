import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as server from "./decisionLog";
import { DECISION_KINDS, kindOf } from "./decisionKind";

describe("decisionKind (#499)", () => {
  it("imports nothing, so client components can use it without node: modules", () => {
    const src = readFileSync(join(process.cwd(), "lib", "decisionKind.ts"), "utf-8");
    const imports = src.split("\n").filter((l) => /^\s*import\b|\bfrom\s+["']|\brequire\(|\bimport\(/.test(l));
    expect(imports).toEqual([]);
    expect(src).not.toMatch(/["']node:/);
  });

  it("is what decisionLog re-exports for the server", () => {
    expect(server.kindOf).toBe(kindOf);
    expect(server.DECISION_KINDS).toBe(DECISION_KINDS);
  });
});
