import { describe, expect, it } from "vitest";

import fixture from "../public/data/larkhall/payment_run.json";
import { auditDetail, isXeroSource, runFileType, type PaymentRun, type RunSource } from "./paymentRuns";

const text = (s: string) => new TextEncoder().encode(s);

describe("payment-run contract", () => {
  it("allows .csv and ASCII .txt only, by extension and bytes", () => {
    expect(runFileType("run.CSV", text("payee,amount\n"))).toBe("csv");
    expect(runFileType("run.std18.txt", text("VOL1 ..."))).toBe("txt");
    expect(runFileType("run.txt", text("café"))).toBeUndefined();
    expect(runFileType("run.csv", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBeUndefined();
    expect(runFileType("run.xlsx", text("a,b"))).toBeUndefined();
    expect(runFileType("run", text("a,b"))).toBeUndefined();
  });

  it("types the engine's fixture and audits counts only", () => {
    const run: PaymentRun = fixture as PaymentRun;
    expect(run.schemaVersion).toBe(1);
    expect(auditDetail(run)).toBe("4 lines: 3 pass, 1 hold, 0 check");
    expect(run.lines.flatMap((l) => l.reasons.flatMap((r) => r.sources)).some(isXeroSource)).toBe(false);
  });

  it("tells a Xero record from a file source (a source: xero client's bills and bank lines)", () => {
    const xero: RunSource = { system: "xero", id: "b-1", updated: "2026-12-01T09:00:00Z", row: "b-1", excerpt: "2026-11-20 Ardmore -120.00",
      url: "https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=b-1" };
    expect([isXeroSource(xero), isXeroSource({ file: "bank/2026-11.csv", row: 3 })]).toEqual([true, false]);
  });
});
