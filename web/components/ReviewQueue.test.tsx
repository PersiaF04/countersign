import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CASES, morphName, type Case } from "../lib/cases";
import { gbp } from "../lib/scenario";
import { catchRank } from "../lib/catches";
import { groupOf, reasonLine } from "../lib/reason";
import ReviewQueue, { rowStatus, sortQueue } from "./ReviewQueue";

afterEach(cleanup);

it("makes each row one link to its case page, named by client and question", () => {
  render(<ReviewQueue />);
  const rows = ["Needs you", "Ready to countersign"].flatMap((name) => within(screen.getByRole("list", { name })).getAllByRole("listitem"));
  expect(rows).toHaveLength(CASES.length);
  for (const c of CASES) {
    const row = rows.find((r) => within(r).queryByRole("link")?.getAttribute("href") === `/cases/${c.id}`)!;
    expect(within(row).getByRole("link").getAttribute("aria-labelledby")).toContain(`q-${c.id}`);
    expect(within(row).getByText(c.verdict.headline)).toBeTruthy();
    expect(within(row).getByText(reasonLine(c))).toBeTruthy();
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

it("says so honestly when there are no cases", () => {
  render(<ReviewQueue cases={[]} />);
  expect(screen.getByText("No open cases.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "See all clients" }).getAttribute("href")).toBe("/clients");
});

it("marks a case this tab decided, so the queue empties as you work", async () => {
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([{ kind: "decision", item: `case:${CASES[1].id}`, action: "approve", saved: "sent", at: "", key: "k" }]));
  render(<ReviewQueue />);
  const link = await screen.findByRole("link", { name: new RegExp(`^${CASES[1].client.name} ${CASES[1].title.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
  expect(within(link.closest("li")!).getByText("Decided")).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "Decided" })).getByRole("link").getAttribute("href")).toBe(`/cases/${CASES[1].id}`);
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

it("leads with what the client didn't ask about: Jordan's VAT threshold, not the answer he got", () => {
  render(<ReviewQueue />);
  const group = screen.getByRole("region", { name: "Spotted, not asked" });
  expect(group.compareDocumentPosition(screen.getByRole("list", { name: "Needs you" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const titles = within(group).getAllByRole("link").map((l) => l.textContent ?? "");
  expect(titles.map((t) => /Bluebell|deposit|£90,000 VAT/.exec(t)?.[0])).toEqual(["Bluebell", "deposit", "£90,000 VAT"]);
  const vat = within(group).getByRole("link", { name: /£90,000 VAT threshold/ });
  expect(vat.getAttribute("href")).toBe("/cases/jordan-lee-tax-bill-check#sec-A0");
  expect(vat.className).toContain("held");
  expect(within(vat).getByText("GOV.UK: Register for VAT")).toBeTruthy();
  expect(within(vat).getByText("Not computed")).toBeTruthy();
  expect(within(group).queryByText(/assistant called|wrong verification/)).toBeNull();
  expect(within(group).getByText("£4,324.00")).toBeTruthy();
  expect(within(group).getByText("9 Dec 2026")).toBeTruthy();
});

it("shows no Spotted group when every alert is what the client asked about", () => {
  render(<ReviewQueue cases={CASES.filter((c) => c.kind === "cis-check")} />);
  expect(screen.queryByText("Spotted, not asked")).toBeNull();
});

it("ranks held payments first, then red before amber", () => {
  const c = CASES[0];
  const mk = (id: string, severity: string, payment_held = false) => ({ alert: { id, severity, title: id, detail: "", payment_held }, case: c });
  expect([mk("a", "amber"), mk("r", "red"), mk("h", "amber", true)].sort((x, y) => catchRank(x) - catchRank(y)).map((x) => x.alert.id)).toEqual(["h", "r", "a"]);
});

it("puts Needs you first, then Ready to countersign, each counted in code", () => {
  render(<ReviewQueue />);
  const [needs, ready] = ["Needs you", "Ready to countersign"].map((name) => screen.getByRole("region", { name: new RegExp(`^${name}`) }));
  expect(needs.compareDocumentPosition(ready) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const [g, el] of [["needs-you", needs], ["ready", ready]] as const)
    expect(within(el).getAllByRole("listitem")).toHaveLength(CASES.filter((c) => groupOf(c) === g).length);
  expect(within(ready).getAllByText(/^All checks passed/).length).toBeGreaterThan(0);
});
