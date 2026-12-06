import { describe, expect, it } from "vitest";
import { caseById } from "./cases";
import { resultLine, signedOn } from "./signedOn";

const snap = { figures: [{ id: "a", pence: 100 }, { id: "b", pence: 200 }], sources: [{ file: "x.csv", row: 3 }] };

describe("signedOn", () => {
  it("keeps every figure's id and pence and each distinct source once, without its excerpt", () => {
    const src = { file: "bank.csv", row: 4, excerpt: "line text" };
    const c = { ...caseById("hughes-cis-check")!, alerts: [], figures: [
      { id: "a", label: "A", pence: 100, display: "£1", sources: [src, { file: "inv.pdf", page: 2 }] },
      { id: "b", label: "B", pence: 250, display: "£2.50", sources: [src] },
    ] };
    expect(signedOn(c)).toEqual({ figures: [{ id: "a", pence: 100 }, { id: "b", pence: 250 }], sources: [{ file: "bank.csv", row: 4 }, { file: "inv.pdf", page: 2 }] });
    const held = { id: "h", label: "H", pence: 432400, display: "£4,324.00", sources: [{ file: "inv.xml" }] };
    const withAlert = signedOn({ ...c, alerts: [{ id: "x", severity: "stop", title: "T", detail: "D", amount: held, sources: [{ file: "mail.eml", message_id: "m1" }] }] });
    expect(withAlert.figures).toContainEqual({ id: "h", pence: 432400 });
    expect(withAlert.sources).toEqual(expect.arrayContaining([{ file: "inv.xml" }, { file: "mail.eml", message_id: "m1" }]));
  });
});

describe("resultLine", () => {
  it("says the n8n save is a log entry, not a send", () => {
    expect(resultLine({ by: "Fiona", signed_on: snap, persisted: true, via: "n8n" }))
      .toBe("Countersigned by Fiona on 2 figures with 1 source attached · saved to the n8n decision log, not sent to the client");
  });
  it("says a KV-only save was kept in the log only", () => {
    expect(resultLine({ by: "Fiona", signed_on: snap, persisted: true, via: "kv" }))
      .toBe("Countersigned by Fiona on 2 figures with 1 source attached · saved in the decision log only, not sent");
  });
  it("says a failed save was neither saved nor sent", () => {
    expect(resultLine({ by: "Fiona", persisted: false, error: "webhook 500" })).toBe("Approval not saved: webhook 500. Nothing was sent.");
  });
  it("reads an old entry with no snapshot", () => {
    expect(resultLine({ by: "Fiona", persisted: true, via: "n8n" })).toContain("Countersigned by Fiona (figures not recorded) ·");
  });
  it("shows the delivery reason as written when the response carries one", () => {
    expect(resultLine({ by: "Fiona", signed_on: snap, persisted: true, via: "n8n", delivery: { state: "sent", reason: "Sent to Helen on Telegram" } }))
      .toBe("Countersigned by Fiona on 2 figures with 1 source attached · Sent to Helen on Telegram");
    expect(resultLine({ by: "Fiona", signed_on: snap, persisted: true, via: "n8n", delivery: { state: "not_sent", reason: "Not sent: the delivery service isn't connected" } }))
      .toContain("Not sent: the delivery service isn't connected");
  });
});
