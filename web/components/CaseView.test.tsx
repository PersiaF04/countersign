import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { caseById, morphName } from "../lib/cases";
import { flushPending } from "../lib/toast";
import { POST as draftPost } from "../app/api/draft/route";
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

it("deal case: STOP alert first, then ask, verdict, figures; evidence collapsed, names from the case", async () => {
  const deal = caseById("larkhall-deal-check")!;
  await act(async () => { render(<CaseView c={deal} />); });
  const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const at = (t: string) => titles.findIndex((x) => x?.startsWith(t));
  const first = deal.client.contact.split(" ")[0];
  expect(at(deal.alerts[0].title)).toBeLessThan(at(`What ${first} asked`));
  expect(at(`What ${first} asked`)).toBeLessThan(at("Verdict"));
  expect(at("Verdict")).toBeLessThan(at("Key figures"));
  expect(at("Key figures")).toBeLessThan(at(`Draft reply to ${first}`));
  expect(at(`Draft reply to ${first}`)).toBeLessThan(at("Sign-off"));
  expect((document.getElementById("evidence") as HTMLDetailsElement).open).toBe(false);
  expect(screen.getAllByRole("button", { name: `Countersign and save: deal check for ${deal.client.name}` })).toHaveLength(2);
});

it("two alerts share one STOP header, each keeps its own content, one sec-A0 anchor", async () => {
  const jl = caseById("jordan-lee-tax-bill-check")!;
  await act(async () => { render(<CaseView c={jl} />); });
  expect(jl.alerts.length).toBeGreaterThan(1);
  expect(screen.getAllByText(/^Stop:/)).toHaveLength(1);
  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(jl.alerts.length);
  jl.alerts.forEach((a, i) => expect(within(alerts[i]).getByRole("heading", { name: a.title })).toBeTruthy());
  expect(document.querySelectorAll("#sec-A0")).toHaveLength(1);
});

it("unrecognised modules render as nothing", async () => {
  const h2s = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  await act(async () => { render(<CaseView c={hughes} />); });
  const plain = h2s();
  cleanup();
  await act(async () => { render(<CaseView c={{ ...hughes, modules: { ...hughes.modules, ledger: true } as typeof hughes.modules }} />); });
  expect(h2s()).toEqual(plain);
});

it("Edit opens the draft in a sheet instead of queueing a decision", async () => {
  const deal = caseById("larkhall-deal-check")!;
  await act(async () => { render(<CaseView c={deal} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Edit: deal check/ })[0]); });
  const sheet = screen.getByRole("dialog", { name: "Edit reply to Maya" });
  expect(within(sheet).getByRole("textbox", { name: "Draft reply to Maya" })).toBeTruthy();
  expect((within(sheet).getByRole("button", { name: "Approve this reply" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText(/queued/)).toBeNull();
  expect(sheet.contains(document.activeElement)).toBe(true);
});

it("case header carries the queue row's title and pill morph, and at risk opens its sources", () => {
  render(<CaseView c={hughes} />);
  expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("view-transition-name")).toBe(morphName(hughes.id, "title"));
  const head = within(screen.getByRole("banner"));
  expect(head.getByText("On hold").style.getPropertyValue("view-transition-name")).toBe(morphName(hughes.id, "pill"));
  fireEvent.click(head.getByRole("button", { name: /£578.00 at risk/ }));
  expect(within(screen.getByRole("dialog")).getAllByRole("link").length).toBeGreaterThan(0);
});

it("Spotted for you: unasked catches first (words + £ + UK rule), collapses when none", async () => {
  const carter = caseById("carter-tax-check")!;
  await act(async () => { render(<CaseView c={carter} />); });
  const h2s = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  expect(h2s.indexOf("Spotted for you")).toBeLessThan(h2s.indexOf("What Helen asked"));
  const spottedAlert = within(screen.getByRole("alert"));
  expect(spottedAlert.getByRole("link", { name: carter.alerts[0].rule!.name })).toBeTruthy();
  expect(spottedAlert.getByText(carter.alerts[0].amount!.display)).toBeTruthy();
  cleanup();
  await act(async () => { render(<CaseView c={caseById("marram-moth-channel-check")!} />); });
  expect(screen.queryByRole("heading", { name: "Spotted for you" })).toBeNull();
  cleanup();
  await act(async () => { render(<CaseView c={hughes} />); });
  expect(screen.queryByRole("heading", { name: "Spotted for you" })).toBeNull();
});

it("Spotted draft: seeds /api/draft, checks figures, labels replay, and promotes to primary only after answering; no draft, no countersign", async () => {
  const carter = caseById("carter-tax-check")!;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
    url === "/api/draft" ? draftPost(new Request("http://t/api/draft", { method: "POST", body: init?.body })) : new Response(JSON.stringify({ persisted: true, via: "test" }))));
  await act(async () => { render(<CaseView c={carter} />); });
  const draftBtn = screen.getByRole("button", { name: "Draft a message to the client" });
  const approveBtns = screen.getAllByRole("button", { name: `Countersign and save: tax set-aside for ${carter.client.name}` });
  expect(draftBtn.className).not.toContain("primary-action");
  expect(approveBtns[0].className).not.toContain("primary-action");
  expect(approveBtns[0].getAttribute("aria-disabled")).toBe("true");
  expect(screen.getAllByText(/No drafted reply to countersign/).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /^Hold payment/ })).toBeNull();

  await act(async () => { fireEvent.click(draftBtn); });
  const sheet = screen.getByRole("dialog", { name: "Draft to Helen" });
  expect(within(sheet).getByText(/Replayed draft/)).toBeTruthy();
  expect(within(sheet).getByText("Every £ and date checked against computed figures.")).toBeTruthy();
  expect((within(sheet).getByRole("button", { name: "Approve this reply" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));

  const bad = await (await draftPost(new Request("http://t/api/draft", { method: "POST", body: JSON.stringify({ case_id: carter.id, alert_id: carter.alerts[0].id, draft: "Invented £9,999." }) }))).json();
  expect(bad.status).toBe("rejected");
  const vat = await (await draftPost(new Request("http://t/api/draft", { method: "POST", body: JSON.stringify({ case_id: "jordan-lee-tax-bill-check", alert_id: "vat.threshold" }) }))).json();
  expect(vat.status).toBe("ok");

  await act(async () => { fireEvent.click(approveBtns[0]); });
  await act(async () => { flushPending(); });
  expect((fetch as ReturnType<typeof vi.fn>).mock.calls.some(([u]) => u === "/api/decisions")).toBe(false);
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: `Edit: tax set-aside for ${carter.client.name}` })[0]); });
  await act(async () => { flushPending(); });
  const decCall = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(([u]) => u === "/api/decisions");
  expect(JSON.parse(String(decCall?.[1]?.body)).text).toBeUndefined();
  expect(draftBtn.className).toContain("primary-action");
});

it("after a saved approval, the case and Just decided say what was signed and that nothing was sent", async () => {
  const signed_on = { figures: [{ id: "a", pence: 1 }, { id: "b", pence: 2 }], sources: [{ file: "x.csv", row: 1 }] };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ persisted: true, via: "n8n", id: 12, decision: { signed_on } }))));
  await act(async () => { render(<CaseView c={caseById("larkhall-deal-check")!} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Countersign and (save|send)/ })[0]); });
  await act(async () => { flushPending(); });
  const line = "on 2 figures with 1 source attached · saved to the n8n decision log, not sent to the client";
  expect(screen.getAllByText((t) => t.startsWith("Countersigned by ") && t.endsWith(line))).toHaveLength(2);
});
