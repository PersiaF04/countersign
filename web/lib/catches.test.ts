import { expect, it } from "vitest";
import { CASES } from "./cases";
import { byRank, clientCatches, figureSource, spottedNotAsked, srcUrl, type EngineCatch } from "./catches";

it("drops a decided case's catches instead of moving them to the client's other open case", () => {
  const cases = CASES.map((c) => (c.id === "jordan-lee-tax-bill-check" ? { ...c, status: "decided" as const } : c));
  expect(spottedNotAsked(cases).filter((x) => x.case.client.id === "jordan-lee")).toEqual([]);
});

it("ranks like engine/catches/rank.py: red before amber, sooner deadline, none last, then more money", () => {
  const c = CASES[0];
  const mk = (id: string, severity: string, deadline: string | null, pence = 0) =>
    ({ alert: { id, severity, title: id, detail: "", deadline, amount: { id, label: "", pence, display: "", sources: [] } }, case: c });
  const got = [mk("a", "amber", "2026-12-01"), mk("r-none", "red", null, 9), mk("r-late", "red", "2026-12-20"), mk("r-small", "red", "2026-11-30", 1), mk("r-big", "red", "2026-11-30", 5)];
  expect(got.sort(byRank).map((x) => x.alert.id)).toEqual(["r-big", "r-small", "r-late", "r-none", "a"]);
});

it("keeps a client's case alerts when the engine has not run for it, and those no engine check covers", () => {
  const ids = (id: string, engine?: Record<string, EngineCatch[]>) => clientCatches(CASES.filter((c) => c.client.id === id), engine).map((x) => x.alert.id);
  expect(ids("carter")).toEqual(["deposit.unprotected:2026-10-01:248077"]);
  expect(ids("carter", {})).toEqual(["deposit.unprotected"]);
  expect(ids("jordan-lee")).toEqual(["vat.threshold", "assistant.contradicts:2026-11-06:300000"]);
  expect(ids("jordan-lee", {})).toEqual(["vat.threshold", "assistant.contradicts"]);
});

it("keeps a Xero catch's own sources and amount with no matching case alert, and links them in Xero (#549)", () => {
  const xero = { file: "xero/inv-1", system: "xero", id: "inv-1", url: "https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=inv-1" };
  const engine = { carter: [{ id: "vat.synced:inv-1", kind: "vat.synced", severity: "amber", title: "t", detail: "d", pence: 1234, sources: [xero] }] };
  const [c] = clientCatches(CASES.filter((x) => x.client.id === "carter"), engine);
  expect(c.alert.amount?.pence).toBe(1234);
  expect(c.alert.amount?.sources).toEqual([xero]);
  expect(srcUrl(figureSource(c.alert.amount!))).toBe(xero.url);
  expect(srcUrl({ file: "xero/x", system: "xero", url: "https://evil.example/x" })).toBeUndefined();
});

it("links an existing catch's pack-path sources to the sample pack, and falls back to the case alert for store-only ids", () => {
  const [c] = clientCatches(CASES.filter((x) => x.client.id === "carter"));
  expect(c.alert.amount?.sources.every((s) => srcUrl(s)?.startsWith("https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/"))).toBe(true);
  const alert = CASES.find((x) => x.client.id === "carter")!.alerts[0];
  const only = { carter: [{ id: alert.id, severity: "red", title: "t", detail: "d", pence: 5, sources: [{ file_id: "f-2" }] }] };
  expect(clientCatches(CASES.filter((x) => x.client.id === "carter"), only)[0].alert.sources).toEqual(alert.amount?.sources ?? alert.sources);
  // A Xero record beside a store-only id (a bank-change email, the CSV copy of a payment) keeps its Xero link.
  const xero = { file: "xero/a", system: "xero", url: "https://go.xero.com/a" };
  const mixed = { carter: [{ id: "x", severity: "red", title: "t", detail: "d", pence: 5, sources: [{ file_id: "f-2" }, xero] }] };
  expect(clientCatches(CASES.filter((x) => x.client.id === "carter"), mixed)[0].alert.amount?.sources).toEqual([xero]);
});
