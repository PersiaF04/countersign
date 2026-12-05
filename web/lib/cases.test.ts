import { describe, expect, it } from "vitest";
import { CASES, caseById } from "./cases";

describe("cases", () => {
  it("maps both clients onto one Case shape", () => {
    expect(CASES.map((c) => c.id)).toEqual(["larkhall-deal-check", "hughes-cis-check"]);
    for (const c of CASES) {
      expect(c.verdict.headline.length).toBeGreaterThan(0);
      expect(c.ask.text.length).toBeGreaterThan(0);
      expect(c.question?.text.length).toBeGreaterThan(0);
    }
  });
  it("keeps the checked money figures", () => {
    expect(caseById("larkhall-deal-check")!.atRisk).toBe(432400);
    expect(caseById("hughes-cis-check")!.atRisk).toBe(57800);
  });
});
