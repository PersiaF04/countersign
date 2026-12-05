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
      if (c.kind !== "vat-check") expect(c.question?.text.length).toBeGreaterThan(0);  // the VAT fix needs no client answer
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
  it("makes the VAT refund overstatement its own case with the engine's £828.13", () => {
    const c = caseById("larkhall-vat-check")!;
    expect(c.title).toBe("VAT return: refund overstated by at least £828.13");
    expect(c.atRisk).toBe(82813);
    expect([c.kind, c.status, c.alerts.length, c.question]).toEqual(["vat-check", "needs-review", 0, undefined]);
    expect(c.ask.text).toBe("Output VAT - Saturday Market 0 (All coffee 0%?)");
    expect(c.ask.source?.cell).toBe("VAT!B5");
    expect(c.figures[0].sources.length).toBeGreaterThan(0);
  });
});
