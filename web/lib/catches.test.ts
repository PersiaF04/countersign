import { expect, it } from "vitest";
import { CASES } from "./cases";
import { byRank, clientCatches, spottedNotAsked, type EngineCatch } from "./catches";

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
