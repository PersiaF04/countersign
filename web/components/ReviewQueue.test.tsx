import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CASES, morphName } from "../lib/cases";
import ReviewQueue from "./ReviewQueue";

afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });
const group = (name: string) => screen.getByRole("list", { name });
const cases = (el: HTMLElement) => within(el).getAllByRole("link").filter((a) => a.getAttribute("href")!.startsWith("/cases/"));
const rowOf = (id: string) => screen.getAllByRole("link").find((a) => a.getAttribute("href") === `/cases/${id}`)!;

it("shows each case once, as one link, split into Needs you and Ready to countersign with counts", () => {
  render(<ReviewQueue />);
  const needs = cases(group("Needs you")).map((a) => a.getAttribute("href"));
  const ready = cases(group("Ready to countersign")).map((a) => a.getAttribute("href"));
  expect(needs).toEqual(["/cases/jordan-lee-tax-bill-check", "/cases/larkhall-deal-check", "/cases/carter-tax-check", "/cases/hughes-cis-check"]);
  expect(ready).toHaveLength(4);
  expect(new Set([...needs, ...ready]).size).toBe(CASES.length);
  expect(screen.getByRole("heading", { name: "Needs you 4" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Ready to countersign 4" })).toBeTruthy();
  expect(screen.queryByText("Spotted, not asked")).toBeNull();
});

it("attaches a catch to its case as Also spotted, with one labelled figure, a due date and a next step", () => {
  render(<ReviewQueue />);
  const deal = rowOf("larkhall-deal-check");
  expect(within(deal).getByText(/Also spotted/).parentElement!.textContent).toMatch(/Bluebell bank details 'changed', due 9 Dec 2026 \(payment held\)/);
  expect(within(deal).getByText("£4,324.00 on hold")).toBeTruthy();
  expect(within(deal).getByText("11 Dec 2026")).toBeTruthy();
  expect(within(deal).getByText("Call Bluebell on the number on file")).toBeTruthy();
  expect(within(rowOf("carter-tax-check")).getByText("£2,480.77 deposit")).toBeTruthy();
  expect(within(rowOf("jordan-lee-tax-bill-check")).getByText("Ask Jordan, not the assistant")).toBeTruthy();
  expect(within(rowOf("larkhall-vat-check")).getByText("Review and countersign")).toBeTruthy();
  expect(screen.queryByText(/NCSC|GOV\.UK/)).toBeNull();
});

it("orders Needs you by engine catch rank and links each figure to its source", () => {
  render(<ReviewQueue />);
  expect(within(rowOf("jordan-lee-tax-bill-check")).getByText(/Also spotted/).parentElement!.textContent).toMatch(/VAT threshold.*due 30 Nov 2026/);
  expect(screen.getByRole("link", { name: "BCI-5549.xml" }).closest("li")!.contains(rowOf("larkhall-deal-check"))).toBe(true);
});

it("gives a red edge only to held payments and never sums unlike money in the header", () => {
  render(<ReviewQueue />);
  const held = screen.getAllByRole("link").filter((a) => a.classList.contains("held")).map((a) => a.getAttribute("href"));
  expect(held).toEqual(["/cases/larkhall-deal-check"]);
  expect(screen.getByRole("heading", { level: 1 }).parentElement!.parentElement!.textContent).toMatch(/£4,324\.00 on hold/);
  expect(screen.queryByText(/at risk/i)).toBeNull();
  expect(screen.queryByText("Sample data")).toBeNull();
});

it("shows no held total when nothing is held", () => {
  render(<ReviewQueue cases={CASES.filter((c) => c.kind === "cis-check")} />);
  expect(screen.queryByText(/on hold/)).toBeNull();
  expect(cases(group("Needs you"))).toHaveLength(1);
});

it("explains how it works until dismissed, and remembers that", async () => {
  render(<ReviewQueue />);
  const how = screen.getByRole("region", { name: "How it works" });
  expect(how.textContent).toMatch(/Clients ask on WhatsApp.*Countersign checks the books and drafts.*You countersign before anything is sent/);
  within(how).getByRole("button", { name: "Got it" }).click();
  expect(await screen.findByRole("list", { name: "Needs you" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "How it works" })).toBeNull();
  cleanup();
  render(<ReviewQueue />);
  await Promise.resolve();
  expect(screen.queryByRole("region", { name: "How it works" })).toBeNull();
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

it("moves a case this tab decided into Decided, so the queue empties as you work", async () => {
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([{ kind: "decision", item: "case:larkhall-vat-check", action: "approve", saved: "sent", at: "", key: "k" }]));
  render(<ReviewQueue />);
  const decided = await screen.findByRole("list", { name: "Decided" });
  expect(within(decided).getByRole("link").getAttribute("href")).toBe("/cases/larkhall-vat-check");
  expect(screen.getByRole("heading", { name: "Ready to countersign 3" })).toBeTruthy();
});

it("a failed save leaves the case open, and approving the deal keeps held money held", async () => {
  const ev = (item: string, action: string, saved: string) => ({ kind: "decision", item, action, saved, at: "", key: item + saved });
  sessionStorage.setItem("larkhall.notifications.events", JSON.stringify([ev("deal", "approve", "sent"), ev("case:larkhall-vat-check", "approve", "failed")]));
  render(<ReviewQueue />);
  await screen.findByRole("list", { name: "Needs you" });
  expect(screen.queryByRole("list", { name: "Decided" })).toBeNull();
  expect(rowOf("larkhall-deal-check").classList.contains("held")).toBe(true);
});

it("names each row's title like its case header, so the route change morphs them", () => {
  render(<ReviewQueue />);
  expect(within(rowOf("larkhall-deal-check")).getByRole("heading").style.getPropertyValue("view-transition-name")).toBe(morphName("larkhall-deal-check", "title"));
});

it("still shows the queue when the browser blocks storage", () => {
  const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  render(<ReviewQueue />);
  expect(screen.getByRole("region", { name: "How it works" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Needs you 4" })).toBeTruthy();
  spy.mockRestore();
});
