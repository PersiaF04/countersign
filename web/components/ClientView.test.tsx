import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { caseById, casesFor } from "../lib/cases";
import { byRank, clientCatches } from "../lib/catches";
import { REVIEWER } from "../lib/firm";
import ClientView from "./ClientView";
import type { TaxPotData } from "./TaxPot";

let decision: unknown = { persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved" };
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(decision)));

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockClear(); });

const larkhall = casesFor("larkhall");

it("renders the reviewer's message with one Call CTA from real case data", () => {
  const c = larkhall.find((x) => x.id === "larkhall-deal-check")!;
  render(<ClientView cases={[c]} />);
  expect(screen.getByText(c.question!.text)).toBeTruthy();
  expect(screen.getByText(c.ask.text).textContent).toBe(`You asked: ${c.ask.text}`);
  expect(screen.getByRole("contentinfo").className).toMatch(/sticky bottom-0/);
  expect(screen.getAllByText(`${REVIEWER} (via her agent)`).length).toBeGreaterThan(0);
  expect(screen.getAllByText(new RegExp(c.client.name)).length).toBeGreaterThan(0);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Yes, only if these conditions are met/);
  expect(screen.getAllByRole("listitem")).toHaveLength(c.verdict.conditions.length);
  expect(screen.getByText(/checking a change of bank details/)).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Call / })).toHaveLength(1);
  expect(screen.getByRole("button", { name: `Call ${REVIEWER}` }).getAttribute("href")).toMatch(/^tel:/);
});

it("lists every case when a client has more than one, each linking to its section", () => {
  const hughes = caseById("hughes-cis-check")!;
  const two = [hughes, { ...hughes, id: "hughes-second", title: "Second question" }];
  render(<ClientView cases={two} />);
  const nav = screen.getByRole("navigation");
  const links = nav.querySelectorAll("a");
  expect([...links].map((a) => a.getAttribute("href"))).toEqual(["#hughes-cis-check", "#hughes-second"]);
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  expect(screen.getByText(/Hughes Build & Renovate/)).toBeTruthy();
});

it("posts the client's written reply to /api/decisions and reports honestly when it is not saved", async () => {
  render(<ClientView cases={larkhall} />);
  fireEvent.click(screen.getByText("Reply in writing instead"));
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "About 16%, 300 kg a week" } });
  fireEvent.click(screen.getByRole("button", { name: `Send to ${REVIEWER}` }));
  expect((await screen.findByRole("status")).textContent).toMatch(/^Not saved/);
  const [, init] = fetchMock.mock.calls.find(([u]) => u === "/api/decisions")!;
  expect(JSON.parse(String(init?.body))).toEqual({ item: "question:larkhall-deal-check", action: "edit", by: "Maya", note: "About 16%, 300 kg a week" });

  decision = { persisted: true, via: "n8n", id: 7 };
  fireEvent.click(screen.getByRole("button", { name: `Send to ${REVIEWER}` }));
  expect(await screen.findByText(`Saved for ${REVIEWER}'s team.`)).toBeTruthy();
});

it("a signed client link answers through /api/client-reply with its bearer token (#400)", async () => {
  window.history.pushState({}, "", "/client/larkhall?token=tok.abc123");
  try {
    render(<ClientView cases={larkhall} />);
    fireEvent.click(screen.getByText("Reply in writing instead"));
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "From January" } });
    fireEvent.click(screen.getByRole("button", { name: `Send to ${REVIEWER}` }));
    await screen.findByRole("status");
    const [url, init] = fetchMock.mock.calls.find(([u]) => u === "/api/client-reply")!;
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer tok.abc123");
    expect(JSON.parse(String(init?.body))).toEqual({ item: "question:larkhall-deal-check", note: "From January" });
    expect(fetchMock.mock.calls.find(([u]) => u === "/api/decisions")).toBeUndefined();
  } finally {
    window.history.pushState({}, "", "/client/larkhall");
  }
});

it("renders Carter's tax pot rows with static figures and expandable working + source links", () => {
  const carter = casesFor("carter");
  const pot = JSON.parse(readFileSync("public/data/carter/tax_pot.json", "utf8")) as TaxPotData;
  const { container } = render(<ClientView cases={carter} taxPot={pot} />);
  expect(screen.getByRole("heading", { name: "Tax pot" })).toBeTruthy();
  expect(screen.getByText("£18,255.64")).toBeTruthy();
  expect(screen.getByText(/36 payments in/)).toBeTruthy();
  const rows = container.querySelectorAll("section[aria-labelledby='tax-pot-heading'] details");
  expect(rows).toHaveLength(pot.rows.length);
  const nov = pot.rows.findIndex((r) => r.date === "2026-11-01" && r.pence === 205000);
  expect(nov).toBeGreaterThan(-1);
  expect(rows[nov].textContent).toContain("+£2,050.00");
  expect(rows[nov].textContent).toContain("Put aside £820.00 (40.0%)");
  expect(rows[nov].textContent).toContain("Pot £6,475.64");
  expect(rows[nov].textContent).toContain(pot.rows[nov].working);
  const links = [...rows[nov].querySelectorAll("a")].map((a) => a.getAttribute("href"));
  expect(links.some((h) => h?.includes("Hollybush_Statement_2026-11.pdf"))).toBe(true);
  expect(links.some((h) => h?.includes("reference/rates.md#L15"))).toBe(true);
});

it("omits the tax pot section when no tax_pot data exists", () => {
  render(<ClientView cases={casesFor("jordan-lee")} taxPot={null} />);
  expect(screen.queryByRole("heading", { name: "Tax pot" })).toBeNull();
});

it("shows the engine's bank_change catch in place of the deal's phish alert for the same invoice", () => {
  const held = clientCatches(larkhall).filter((x) => x.alert.invoice === "BCI-5549");
  expect(held.map((x) => [x.alert.kind, x.alert.amount?.display, x.case.id])).toEqual([["bank_change", "£4,324.00", "larkhall-deal-check"]]);
  expect(held[0].alert.sources?.length).toBeGreaterThan(0); // links from the deal's phish alert
});

it("lists the client's catches in engine rank, each figure with its source link", () => {
  const jordan = casesFor("jordan-lee");
  render(<ClientView cases={jordan} catches={clientCatches(jordan).sort(byRank)} />);
  const items = within(screen.getByRole("region", { name: "Also spotted" })).getAllByRole("listitem");
  expect(items.map((li) => /VAT threshold|assistant/.exec(li.textContent ?? "")?.[0])).toEqual(["VAT threshold", "assistant"]);
  expect(within(items[0]).getByText("£91,300.00")).toBeTruthy();
  expect(within(items[0]).getByRole("link", { name: "Invoices 2025-26.xlsx" }).getAttribute("href")).toMatch(/samples\/keane-keith\/pack\/clients\/jordan-lee\/invoices\//);
  expect(within(items[1]).getByText("£3,000.00")).toBeTruthy();
  expect(within(items[1]).getByRole("link", { name: "transactions-2026-11.json" })).toBeTruthy();
});
