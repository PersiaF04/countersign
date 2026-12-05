import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { caseById } from "../lib/cases";
import CaseView from "./CaseView";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ logged: true, items: [], entries: [] }))));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const hughes = caseById("hughes-cis-check")!;

it("CIS case: engine verdict, key figures open their real sources, invoice table from the cis module", () => {
  render(<CaseView c={hughes} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(hughes.title);
  expect(screen.getByText(hughes.verdict.headline)).toBeTruthy();
  const figs = within(screen.getByRole("heading", { name: "Key figures" }).closest("section")!);
  for (const f of hughes.figures) {
    fireEvent.click(figs.getByRole("button", { name: new RegExp(`^${f.label.replace(/[()%]/g, ".")}`) }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(f.display)).toBeTruthy();
    expect(within(dlg).getAllByRole("link")).toHaveLength(f.sources.length);
    fireEvent.click(within(dlg).getByRole("button", { name: "Close" }));
  }
  for (const r of (hughes.raw as { cis: { invoice: string }[] }).cis) expect(screen.getByText(r.invoice)).toBeTruthy();
  expect(screen.queryByText("Cash forecast by scenario")).toBeNull();
});

it("deal case: review order, evidence collapsed, names from the case", async () => {
  const deal = caseById("larkhall-deal-check")!;
  await act(async () => { render(<CaseView c={deal} />); });
  const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const at = (t: string) => titles.findIndex((x) => x?.startsWith(t));
  const first = deal.client.contact.split(" ")[0];
  expect(at(`What ${first} asked`)).toBeLessThan(at("Verdict"));
  expect(at("Verdict")).toBeLessThan(at(deal.alerts[0].title));
  expect(at(deal.alerts[0].title)).toBeLessThan(at("Key figures"));
  expect(at("Key figures")).toBeLessThan(at(`Draft reply to ${first}`));
  expect(at(`Draft reply to ${first}`)).toBeLessThan(at("Sign-off"));
  expect((document.getElementById("evidence") as HTMLDetailsElement).open).toBe(false);
  expect(screen.getAllByRole("button", { name: `Approve and save: deal check for ${deal.client.name}` })).toHaveLength(2);
});
