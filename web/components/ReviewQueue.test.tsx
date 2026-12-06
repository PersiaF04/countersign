import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CASES, morphName, type Case } from "../lib/cases";
import { gbp } from "../lib/scenario";
import { byRank, clientCatches, spottedNotAsked, type EngineCatch } from "../lib/catches";
import ReviewQueue, { rowStatus, sortQueue } from "./ReviewQueue";

afterEach(cleanup);

it("makes each row one link to its case page, named by client and question", () => {
  render(<ReviewQueue />);
  const rows = within(screen.getByRole("list", { name: "Cases" })).getAllByRole("listitem");
  expect(rows).toHaveLength(CASES.length);
  for (const c of CASES) {
    const row = rows.find((r) => within(r).queryByRole("link")?.getAttribute("href") === `/cases/${c.id}`)!;
    expect(within(row).getByRole("link").getAttribute("aria-labelledby")).toContain(`q-${c.id}`);
    expect(within(row).getByText(c.verdict.headline)).toBeTruthy();
    const links = within(row).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe(`/cases/${c.id}`);
    expect(within(row).queryByRole("button")).toBeNull();
  }
});

it("shows money at risk in pounds and the due date", () => {
  render(<ReviewQueue />);
  expect(screen.getByText("£578.00")).toBeTruthy();
  expect(screen.getByText("11 Dec 2026")).toBeTruthy();
});

it("sorts held money first, then needs review, then decided", () => {
  const mk = (id: string, status: Case["status"], atRisk: number) => ({ ...CASES[0], id, status, atRisk });
  const order = sortQueue([mk("d", "decided", 0), mk("r", "needs-review", 5000), mk("h", "on-hold", 100), mk("big", "on-hold", 900)]);
  expect(order.map((c) => c.id)).toEqual(["big", "h", "r", "d"]);
});

it("shows a status only when it says more than the queue does", () => {
  const now = new Date("2026-12-06T09:00:00Z");
  const plain = { ...CASES[0], alerts: [], due: undefined, status: "needs-review" as const };
  const held = { ...plain, alerts: [{ ...CASES[0].alerts[0], payment_held: true, title: "Bluebell bank details 'changed'" }] };
  expect(rowStatus(held, now)).toEqual({ tone: "held", text: "Bank details changed" });
  expect(rowStatus(plain, now)).toBeNull();
  const advisory = { ...held, status: "on-hold" as const, alerts: [{ ...held.alerts[0], payment_held: false }] };
  expect(rowStatus(advisory, now)).toBeNull();
  expect(rowStatus({ ...advisory, heldByYou: true }, now)).toEqual({ tone: "held", text: "Payment held" });
  expect(rowStatus({ ...plain, status: "decided" }, now)?.text).toBe("Decided");
  expect(rowStatus({ ...plain, due: "2026-12-08" }, now)?.text).toBe("Due in 2 days");
  expect(rowStatus({ ...plain, due: "2026-12-07" }, now)?.text).toBe("Due tomorrow");
  expect(rowStatus({ ...plain, due: "2026-12-05" }, now)?.text).toBe("Overdue");
  expect(rowStatus({ ...plain, due: "2026-12-11" }, now)).toBeNull();
});

it("marks a held payment with a red rule and the reason in words, never an On hold tag", () => {
  render(<ReviewQueue />);
  const link = screen.getAllByRole("link").find((a) => a.getAttribute("href") === "/cases/larkhall-deal-check")!;
  expect(link.classList.contains("held")).toBe(true);
  expect(within(link).getByText("Bank details changed").classList.contains("pill")).toBe(false);
  expect(screen.queryByText("On hold")).toBeNull();
});

it("a firm with no cases gets one action and no figures", () => {
  render(<ReviewQueue cases={[]} />);
  expect(screen.getByRole("heading", { name: "No cases to review yet" })).toBeTruthy();
  expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Connect a client folder", "/upload"]]);
  expect(screen.queryByText(/£|at risk/)).toBeNull();
});

it("says so when every case is decided", () => {
  render(<ReviewQueue cases={CASES.slice(0, 1).map((c) => ({ ...c, status: "decided" as const, alerts: [] }))} />);
  expect(screen.getByText("No open cases.")).toBeTruthy();
  expect(screen.queryByText("Connect a client folder")).toBeNull();
});

it("marks a case this tab decided, so the queue empties as you work", async () => {
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([{ kind: "decision", item: `case:${CASES[1].id}`, action: "approve", saved: "sent", at: "", key: "k" }]));
  render(<ReviewQueue />);
  const link = await screen.findByRole("link", { name: new RegExp(`^${CASES[1].client.name} ${CASES[1].title.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
  expect(within(link.closest("li")!).getByText("Decided")).toBeTruthy();
  expect(screen.getByText(String(CASES.length - 1))).toBeTruthy();
  sessionStorage.clear();
});

it("a failed save leaves the case open, and approving the deal keeps held money held", async () => {
  const deal = CASES.find((c) => c.alerts.some((a) => a.payment_held))!;
  const ev = (item: string, action: string, saved: string) => ({ kind: "decision", item, action, saved, at: "", key: item + saved });
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([ev("deal", "approve", "sent"), ev(`case:${CASES[1].id}`, "approve", "failed"), ev(`case:${CASES[1].id}`, "approve", "sent")]));
  render(<ReviewQueue />);
  const row = async (c: Case) => (await screen.findByRole("link", { name: new RegExp(`^${c.client.name} ${(c.title || c.ask.text).slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })).closest("li")!;
  expect(within(await row(CASES[1])).queryByText("Decided")).toBeNull();
  expect(within(await row(deal)).getByText("Bank details changed")).toBeTruthy();
  sessionStorage.clear();
});

it("names each row's title and pill like its case header, so the route change morphs them", () => {
  const held = CASES.find((c) => c.alerts.some((a) => a.payment_held))!;
  render(<ReviewQueue />);
  const row = screen.getByRole("link", { name: new RegExp(`^${held.client.name} ${held.title.replace(/[?()]/g, ".")}`) }).closest("li")!;
  expect(within(row).getByRole("heading").style.getPropertyValue("view-transition-name")).toBe(morphName(held.id, "title"));
  expect(within(row).getByText(rowStatus(held)!.text).style.getPropertyValue("view-transition-name")).toBe(morphName(held.id, "pill"));
});

it("the header's £ at risk eases up but always reads the final total", () => {
  render(<ReviewQueue />);
  const total = CASES.filter((c) => c.status !== "decided").reduce((n, c) => n + c.atRisk, 0);
  expect(screen.getAllByText(gbp(total)).some((el) => el.className === "sr-only")).toBe(true);
  expect(document.querySelectorAll("li.m-cascade").length).toBe(CASES.length);
});

it("leads with what the client didn't ask about, in engine rank: Helen's deposit, overdue since 31 Oct, first", () => {
  render(<ReviewQueue />);
  const group = screen.getByRole("region", { name: "Spotted, not asked" });
  expect(group.compareDocumentPosition(screen.getByRole("list", { name: "Cases" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const titles = within(group).getAllByRole("link").map((l) => l.textContent ?? "");
  expect(titles.map((t) => /Bluebell|deposit|VAT threshold/.exec(t)?.[0]).filter(Boolean)).toEqual(["deposit", "VAT threshold", "Bluebell"]);
  const vat = within(group).getByRole("link", { name: /£90,000.00 VAT threshold/ });
  expect(vat.getAttribute("href")).toBe("/cases/jordan-lee-tax-bill-check#sec-A0");
  expect(vat.className).toContain("held");
  expect(within(vat).getByText("GOV.UK: Register for VAT")).toBeTruthy();
  expect(within(vat).getByText("£91,300.00")).toBeTruthy();
  expect(within(vat).getByText("30 Nov 2026")).toBeTruthy();
  const src = within(group).getByRole("link", { name: "Invoices 2025-26.xlsx" });
  expect(src.getAttribute("href")).toContain("data/pack/clients/jordan-lee/invoices/");
  expect(within(group).queryByText(/assistant called|wrong verification/)).toBeNull();
  expect(within(group).getByText("£4,324.00")).toBeTruthy();
  expect(within(group).getByRole("link", { name: "BCI-5549.xml" })).toBeTruthy();
  expect(within(group).getByText("9 Dec 2026")).toBeTruthy();
});

it("drops a decided case's catches instead of moving them to the client's other open case", () => {
  const cases = CASES.map((c) => (c.id === "jordan-lee-tax-bill-check" ? { ...c, status: "decided" as const } : c));
  expect(spottedNotAsked(cases).filter((x) => x.case.client.id === "jordan-lee")).toEqual([]);
});

it("shows no Spotted group when every alert is what the client asked about", () => {
  render(<ReviewQueue cases={CASES.filter((c) => c.kind === "cis-check")} />);
  expect(screen.queryByText("Spotted, not asked")).toBeNull();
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
