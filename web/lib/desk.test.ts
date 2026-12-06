import { expect, it } from "vitest";
import { CASES } from "./cases";
import { needsYou, nextStep, rowFigure, sortDesk } from "./desk";

const base = CASES.find((c) => c.kind === "cis-check")!;
const alert = (id: string, severity: string, extra = {}) => ({ id, severity, title: id, detail: "", ...extra });

it("puts held money first, then red catches before amber, then the earliest due date", () => {
  const mk = (id: string, alerts: object[], due?: string) => ({ ...base, id, due, alerts: alerts as never });
  const order = sortDesk([mk("plain", []), mk("amber", [alert("a.x", "amber")]), mk("red-late", [alert("r.x", "red")], "2027-01-01"), mk("red-soon", [alert("r.y", "red")], "2026-12-20"), mk("held", [alert("p.x", "amber", { payment_held: true })])]);
  expect(order.map((c) => c.id)).toEqual(["held", "red-soon", "red-late", "amber", "plain"]);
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
  expect(CASES.map(rowFigure)).toEqual(["£4,324.00 on hold", "£3,000.00 to confirm", "£2,480.77 deposit", "£578.00 to refund", "£828.13 VAT to add", "£403.20 without receipts", "£161.14 without receipts", null]);
});
