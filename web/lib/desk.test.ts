import { expect, it } from "vitest";
import { CASES } from "./cases";
import { deskRows, needsYou, nextStep, rowFigure, sortDesk } from "./desk";

const base = CASES.find((c) => c.kind === "cis-check")!;
const alert = (id: string, severity: string, extra = {}) => ({ id, severity, title: id, detail: "", ...extra });

it("puts what you held first, then engine catch rank, then open checks, then the earliest due date", () => {
  const mk = (id: string, extra: object, due?: string) => ({ ...base, id, due, alerts: [], ...extra });
  const order = sortDesk([mk("late", {}, "2027-01-01"), mk("soon", {}, "2026-12-20"), mk("check", { alerts: [alert("c.x", "amber")] }), mk("rank1", { rank: 1 }), mk("rank0", { rank: 0 }), mk("held", { heldByYou: true })]);
  expect(order.map((c) => c.id)).toEqual(["held", "rank0", "rank1", "check", "soon", "late"]);
  expect(deskRows(CASES).filter((c) => c.rank != null).sort((a, b) => a.rank! - b.rank!).map((c) => c.id)).toEqual(["carter-tax-check", "jordan-lee-tax-bill-check", "larkhall-deal-check"]);
});

it("needs you for held money or any open check, asked or not", () => {
  expect(needsYou({ ...base, alerts: [] })).toBe(false);
  expect(needsYou(base)).toBe(true);
  expect(nextStep(base)).toBe("Clear the check before you reply");
  expect(needsYou({ ...base, alerts: [], heldByYou: true })).toBe(true);
  expect(nextStep({ ...base, heldByYou: true })).toBe("Decide on the held payment");
  expect(needsYou({ ...base, alerts: [alert("deposit.x", "red")] })).toBe(true);
});

it("only offers a draft to review where the engine drafted one", () => {
  const deal = CASES.find((c) => c.kind === "deal-check")!;
  expect(nextStep({ ...deal, alerts: [] })).toBe("Review the draft");
  expect(nextStep({ ...base, alerts: [] })).toBe("Review and countersign");
});

it("labels every figure with what the money is", () => {
  expect(CASES.map((c) => rowFigure(c)?.text ?? null)).toEqual(["£4,324.00 on hold", "£3,000.00 to confirm", "£2,480.77 deposit", "£578.00 to refund", "£828.13 VAT to add", "£403.20 without receipts", "£161.14 without receipts", null]);
});

it("ranks from the catches it is given, so the desk can use the signed-in route's (#496)", () => {
  // No engine output for any client: every rank falls back to the cases' own alerts, none from the bundle.
  const bundled = deskRows(CASES).filter((c) => c.rank != null).length;
  const none = deskRows(CASES, {});
  expect(bundled).toBeGreaterThan(0);
  expect(none.map((c) => c.id)).toEqual(CASES.map((c) => c.id));
  expect(none).not.toEqual(deskRows(CASES));
});
