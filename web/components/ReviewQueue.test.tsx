import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CASES, morphName, type Case } from "../lib/cases";
import { gbp } from "../lib/scenario";
import ReviewQueue, { sortQueue } from "./ReviewQueue";

afterEach(cleanup);

it("lists every case with one Open link to its case page", () => {
  render(<ReviewQueue />);
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(CASES.length);
  for (const c of CASES) {
    const row = rows.find((r) => within(r).queryByRole("link", { name: /open/i })?.getAttribute("href") === `/cases/${c.id}`)!;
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

it("pills only held and decided cases", () => {
  const mk = (id: string, status: Case["status"]) => ({ ...CASES[0], id, status });
  render(<ReviewQueue cases={[mk("h", "on-hold"), mk("r", "needs-review"), mk("d", "decided")]} />);
  expect(screen.getByText("On hold")).toBeTruthy();
  expect(screen.getByText("Decided")).toBeTruthy();
  expect(screen.queryByText("Needs review")).toBeNull();
});

it("says so honestly when there are no cases", () => {
  render(<ReviewQueue cases={[]} />);
  expect(screen.getByText("No open cases.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "See all clients" }).getAttribute("href")).toBe("/clients");
});

it("marks a case this tab decided, so the queue empties as you work", async () => {
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([{ kind: "decision", item: `case:${CASES[1].id}`, action: "approve", saved: "sent", at: "", key: "k" }]));
  render(<ReviewQueue />);
  const link = await screen.findByRole("link", { name: new RegExp(`^Open ${CASES[1].client.name}`) });
  expect(within(link.closest("li")!).getByText("Decided")).toBeTruthy();
  expect(screen.getByText(String(CASES.length - 1))).toBeTruthy();
  sessionStorage.clear();
});

it("a failed save leaves the case open, and approving the deal keeps held money held", async () => {
  const deal = CASES.find((c) => c.alerts.some((a) => a.payment_held))!;
  const ev = (item: string, action: string, saved: string) => ({ kind: "decision", item, action, saved, at: "", key: item + saved });
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([ev("deal", "approve", "sent"), ev(`case:${CASES[1].id}`, "approve", "failed"), ev(`case:${CASES[1].id}`, "approve", "sent")]));
  render(<ReviewQueue />);
  const row = async (c: Case) => (await screen.findByRole("link", { name: new RegExp(`^Open ${c.client.name}: ${(c.title || c.ask.text).slice(0, 12)}`) })).closest("li")!;
  expect(within(await row(CASES[1])).queryByText("Decided")).toBeNull();
  expect(within(await row(deal)).getByText("On hold")).toBeTruthy();
  sessionStorage.clear();
});

it("names each row's title and pill like its case header, so the route change morphs them", () => {
  const held = CASES.find((c) => c.status === "on-hold")!;
  render(<ReviewQueue />);
  const row = screen.getByRole("link", { name: new RegExp(`^Open ${held.client.name}: ${held.title.replace(/[?()]/g, ".")}`) }).closest("li")!;
  expect(within(row).getByRole("heading").style.getPropertyValue("view-transition-name")).toBe(morphName(held.id, "title"));
  expect(within(row).getByText("On hold").style.getPropertyValue("view-transition-name")).toBe(morphName(held.id, "pill"));
});

it("the header's £ at risk eases up but always reads the final total", () => {
  render(<ReviewQueue />);
  const total = CASES.filter((c) => c.status !== "decided").reduce((n, c) => n + c.atRisk, 0);
  expect(screen.getAllByText(gbp(total)).some((el) => el.className === "sr-only")).toBe(true);
  expect(document.querySelectorAll("li.m-cascade").length).toBe(CASES.length);
});
