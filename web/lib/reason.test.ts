import { expect, it } from "vitest";
import { CASES } from "./cases";
import { checkDraft } from "./figureCheck";
import { caseFigures, groupOf, reasonLine } from "./reason";

const byId = (id: string) => CASES.find((c) => c.id === id)!;

it("splits the sample cases by what each case says, not a new state", () => {
  const needs = CASES.filter((c) => groupOf(c) === "needs-you").map((c) => c.id).sort();
  const ready = CASES.filter((c) => groupOf(c) === "ready").map((c) => c.id).sort();
  expect(needs).toEqual(["carter-tax-check", "hughes-cis-check", "jordan-lee-tax-bill-check", "larkhall-deal-check", "marram-moth-channel-check"]);
  expect(ready).toEqual(["jordan-lee-receipts-chase", "larkhall-receipts-chase", "larkhall-vat-check"]);
  expect(groupOf({ ...byId("larkhall-vat-check"), status: "decided" })).toBe("decided");
  expect(groupOf({ ...byId("larkhall-vat-check"), status: "on-hold" })).toBe("needs-you");
});

it("gives every sample case one computed reason line whose £ and dates all have a figure", () => {
  for (const c of CASES) {
    const line = reasonLine(c);
    expect(line).not.toBe("");
    expect(line).not.toContain("\n");
    expect(checkDraft(line, caseFigures(c)).unmatched).toEqual([]);
  }
  expect(reasonLine(byId("jordan-lee-tax-bill-check"))).toMatch(/^2 alerts to clear · Jordan's UK fees passed the £90,000 VAT/);
  expect(reasonLine(byId("marram-moth-channel-check"))).toMatch(/^4 things I can't tell · Whether Etsy buyers/);
  expect(reasonLine(byId("larkhall-receipts-chase"))).toBe("All checks passed · rests on LONDON DIRECT ONLINE 2026-10-03, £84.00");
  expect(reasonLine(byId("larkhall-vat-check"))).toBe("All checks passed · rests on Output VAT missing on market hot drinks (Sep–Nov), £828.13");
});

it("fails the checker for a £ with no figure behind it, and drops that detail from the line", () => {
  const vat = byId("larkhall-vat-check");
  expect(checkDraft("All checks passed · rests on £999.99", caseFigures(vat)).ok).toBe(false);
  expect(reasonLine({ ...vat, verdict: { ...vat.verdict, figures: [{ ...vat.figures[0], display: "£1.00" }] } })).toBe("All checks passed");
});
