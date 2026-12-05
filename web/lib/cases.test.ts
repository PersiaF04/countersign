import { describe, expect, it } from "vitest";
import { CASES, caseById } from "./cases";

describe("cases", () => {
  it("maps every client onto one Case shape", () => {
    const ids = CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CASES) {
      expect(c.id).toBe(`${c.client.id}-${c.kind}`);
      expect(c.verdict.headline.length).toBeGreaterThan(0);
      expect(c.ask.text.length).toBeGreaterThan(0);
      expect(c.question?.text.length).toBeGreaterThan(0);
    }
  });
  it("keeps the checked money figures", () => {
    expect(caseById("larkhall-deal-check")!.atRisk).toBe(432400);
    expect(caseById("hughes-cis-check")!.atRisk).toBe(57800);
  });
  it("chases Tom's four missing Q3 receipts and clears the two that match", () => {
    const c = caseById("larkhall-receipts-chase")!;
    expect(c.title).toBe("4 receipts missing for Q3");
    expect(c.atRisk).toBe(8400 + 8280 + 14400 + 9240);
    expect([c.client.name, c.client.contact, c.status]).toEqual(["Larkhall Coffee Roasters", "Maya Fernandes", "needs-review"]);
    expect(c.verdict.headline).toBe("Chase 4 missing receipts (£403.20); approve 2 with matching receipts");
    expect(c.verdict.conditions.filter((x) => x.endsWith("ready to approve"))).toHaveLength(2);
    expect(c.modules).toEqual({ receipts: true });
    expect(c.ask.source?.message_id).toBe("<kk-ql-lar-20261127@keane-keith.test>");
  });
});
