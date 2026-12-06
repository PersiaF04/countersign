import { describe, expect, it } from "vitest";

import fixture from "../public/data/larkhall/payment_run.json";
import { auditDetail, runFileType, type PaymentRun } from "./paymentRuns";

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
  });
});
