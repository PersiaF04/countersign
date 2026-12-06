import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { caseById, morphName } from "../lib/cases";
import { nextStep } from "../lib/desk";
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

const larkhall = () => caseById("larkhall-deal-check")!;
const answer = () => within(screen.getByRole("heading", { name: "The answer" }).closest("section")!);
const calls = (u: string) => (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([x, init]) => x === u && init?.method === "POST");

it("CIS case: the answer and its figures open their real sources, invoice table from the cis module", () => {
  render(<CaseView c={hughes} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(hughes.title);
  expect(answer().getByText(hughes.verdict.headline)).toBeTruthy();
  for (const f of hughes.figures) {
    fireEvent.click(answer().getByRole("button", { name: new RegExp(`^${f.label.replace(/[()%]/g, ".")}`) }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(f.display)).toBeTruthy();
    expect(within(dlg).getAllByRole("link")).toHaveLength(f.sources.length);
    fireEvent.click(within(dlg).getByRole("button", { name: "Close" }));
  }
  for (const r of (hughes.raw as { cis: { invoice: string }[] }).cis) expect(screen.getByText(r.invoice)).toBeTruthy();
  expect(screen.queryByText("Cash forecast by scenario")).toBeNull();
});

it("deal case: answer first, then the catch, the files, the sign-off; countersign waits for the catch", async () => {
  const deal = larkhall();
  await act(async () => { render(<CaseView c={deal} />); });
  const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const at = (t: string) => titles.findIndex((x) => x?.startsWith(t));
  expect(at("The answer")).toBe(0);
  expect(at(deal.alerts[0].title)).toBeGreaterThan(0);
  expect(at(deal.alerts[0].title)).toBeLessThan(at("Built from"));
  expect(at("Built from")).toBeLessThan(at("Sign-off"));
  // #556: sign-off is step 3, the last card of the case; "3 Countersign" in the step strip jumps to it.
  if (deal.question) expect(at("One question for")).toBeLessThan(at("Sign-off"));
  expect(at("Sign-off")).toBe(titles.length - 1);
  expect(screen.getByRole("link", { name: "3 Countersign" }).getAttribute("href")).toBe("#sign-off");
  expect(document.getElementById("sign-off")?.querySelector("h2")?.textContent).toBe("Sign-off");
  expect((document.getElementById("evidence") as HTMLDetailsElement).open).toBe(false);
  const approve = screen.getAllByRole("button", { name: `Countersign: deal check for ${deal.client.name}` });
  expect(approve).toHaveLength(2);
  for (const b of approve) expect(b.getAttribute("aria-disabled")).toBe("true");
  expect(screen.getAllByText("Mark the catch as dealt with first").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("button", { name: /^Hold payment/ })).toHaveLength(2);
});

it("a held case leads with 'Held: payment stopped' and the call as its next step", async () => {
  const deal = larkhall();
  await act(async () => { render(<CaseView c={deal} />); });
  const head = within(screen.getByRole("banner"));
  expect(head.getByText("Held: payment stopped")).toBeTruthy();
  expect(head.getByText(nextStep(deal))).toBeTruthy();
  expect(head.queryByText(/^Needs you/)).toBeNull();
});

it("each catch is its own card with one sec-A0 anchor; header says one status from the desk", async () => {
  const jl = caseById("jordan-lee-tax-bill-check")!;
  await act(async () => { render(<CaseView c={jl} />); });
  expect(jl.alerts.length).toBeGreaterThan(1);
  for (const a of jl.alerts) expect(screen.getByRole("region", { name: a.title })).toBeTruthy();
  expect(document.querySelectorAll("#sec-A0")).toHaveLength(1);
  const head = within(screen.getByRole("banner"));
  expect(head.getByText(`Needs you: ${nextStep(jl)}`)).toBeTruthy();
  expect(head.queryByText(/at risk|On hold|Sample data/)).toBeNull();
  expect(head.getByRole("list", { name: "Order of work" }).querySelector("[aria-current=step]")!.textContent).toContain("Clear the catch");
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
  await act(async () => { render(<CaseView c={larkhall()} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Edit: deal check/ })[0]); });
  const sheet = screen.getByRole("dialog", { name: "Edit reply to Maya" });
  expect(within(sheet).getByRole("textbox", { name: "Draft reply to Maya" })).toBeTruthy();
  expect((within(sheet).getByRole("button", { name: "Approve this reply" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText(/queued/)).toBeNull();
  expect(sheet.contains(document.activeElement)).toBe(true);
});

it("a case with no catch starts at Check the answer; with no reply to sign it isn't called ready", async () => {
  const mm = caseById("marram-moth-channel-check")!;
  await act(async () => { render(<CaseView c={mm} />); });
  const head = within(screen.getByRole("banner"));
  expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("view-transition-name")).toBe(morphName("marram-moth-channel-check", "title"));
  expect(head.getByText(`Needs you: ${nextStep(mm)}`)).toBeTruthy();
  const steps = head.getByRole("list", { name: "Order of work" }).querySelectorAll("li");
  expect([...steps].map((l) => l.textContent)).toEqual(["2 Check the answer", "→3 Countersign"]);
  expect(steps[0].getAttribute("aria-current")).toBe("step");
});

it("Built from N files lists every file by its full name, each opening its sources", async () => {
  await act(async () => { render(<CaseView c={larkhall()} />); });
  const list = screen.getByRole("list", { name: "Evidence for this sign-off" });
  const files = within(list).getAllByRole("button");
  expect(screen.getByRole("heading", { name: `Built from ${files.length} files` })).toBeTruthy();
  expect(within(list).queryByText(/\d+ more/)).toBeNull();
  for (const b of files) expect(b.textContent).toContain(b.getAttribute("title"));
});

it("Mark as dealt with logs catch.resolved, clears the catch and moves the status on", async () => {
  const carter = caseById("carter-tax-check")!;
  await act(async () => { render(<CaseView c={carter} />); });
  const card = within(screen.getByRole("region", { name: carter.alerts[0].title }));
  expect(card.getByRole("link", { name: carter.alerts[0].rule!.name })).toBeTruthy();
  expect(card.getByText(carter.alerts[0].amount!.display).className).toContain("text-alert");
  await act(async () => { fireEvent.click(card.getByRole("button", { name: "Mark as dealt with" })); });
  await act(async () => { flushPending(); });
  const body = JSON.parse(String(calls("/api/decisions")[0][1]?.body));
  expect(body).toMatchObject({ item: `alert:${carter.alerts[0].id}`, kind: "catch.resolved", case_id: carter.id });
  expect(screen.queryByRole("region", { name: carter.alerts[0].title })).toBeNull();
  expect(screen.getByText(`Dealt with: ${carter.alerts[0].title}`)).toBeTruthy();
  expect(within(screen.getByRole("banner")).getByText(`Needs you: ${nextStep(carter)}`)).toBeTruthy();
  expect(screen.getAllByText(/No drafted reply to countersign/).length).toBeGreaterThan(0);
});

it("Spotted draft: seeds /api/draft and checks figures as a secondary action; no draft, no countersign", async () => {
  const carter = caseById("carter-tax-check")!;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
    url === "/api/draft" ? draftPost(new Request("http://t/api/draft", { method: "POST", body: init?.body })) : new Response(JSON.stringify({ persisted: true, via: "test" }))));
  await act(async () => { render(<CaseView c={carter} />); });
  const draftBtn = screen.getByRole("button", { name: "Draft a note to Helen" });
  const approveBtns = screen.getAllByRole("button", { name: `Countersign: tax set-aside for ${carter.client.name}` });
  expect(draftBtn.className).toContain("btn-ghost");
  expect(approveBtns[0].className).not.toContain("primary-action");
  expect(approveBtns[0].getAttribute("aria-disabled")).toBe("true");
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
  expect(calls("/api/decisions")).toHaveLength(0);
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: `Edit: tax set-aside for ${carter.client.name}` })[0]); });
  await act(async () => { flushPending(); });
  expect(JSON.parse(String(calls("/api/decisions")[0]?.[1]?.body)).text).toBeUndefined();
});

it("after a saved approval, the case and Just decided say what was signed and that nothing was sent", async () => {
  const signed_on = { figures: [{ id: "a", pence: 1 }, { id: "b", pence: 2 }], sources: [{ file: "x.csv", row: 1 }] };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ persisted: true, via: "n8n", id: 12, decision: { signed_on } }))));
  await act(async () => { render(<CaseView c={larkhall()} />); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mark as dealt with" })); });
  await act(async () => { flushPending(); });
  const approve = screen.getAllByRole("button", { name: /^Countersign(:| and send)/ })[0];
  expect(approve.className).toContain("primary-action");
  await act(async () => { fireEvent.click(approve); });
  await act(async () => { flushPending(); });
  const line = "on 2 figures with 1 source attached · saved to the n8n decision log, not sent to the client";
  expect(screen.getAllByText((t) => t.startsWith("Countersigned by ") && t.endsWith(line))).toHaveLength(2);
  expect(within(screen.getByRole("banner")).getByText("Decided")).toBeTruthy();
});

const withDelivery = (status: unknown) => vi.fn(async (url: string, init?: RequestInit) => {
  if (String(url).startsWith("/api/delivery-status")) {
    if (status instanceof Error) return Promise.reject(status);
    return new Response(JSON.stringify(status), { status: status === "fail" ? 500 : 200 });
  }
  if (url === "/api/draft") return draftPost(new Request("http://t/api/draft", { method: "POST", body: init?.body }));
  return new Response(JSON.stringify({ persisted: true, via: "test" }));
});

it("'Countersign and send' shows only while delivery-status says ready", async () => {
  const deal = larkhall();
  vi.stubGlobal("fetch", withDelivery({ channel: "telegram", ready: true, reason: "Telegram is connected" }));
  await act(async () => { render(<CaseView c={deal} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Draft reply" })[0]); });
  await act(async () => { flushPending(); });
  expect(screen.getAllByRole("button", { name: /^Countersign and send to Maya: deal check/ }).length).toBeGreaterThan(0);
  expect(screen.queryByText("Telegram is connected")).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mark as dealt with" })); });
  await act(async () => { flushPending(); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Countersign and send to Maya: deal check/ })[0]); });
  await act(async () => { flushPending(); });
  expect(JSON.parse(String(calls("/api/decisions")[1]?.[1]?.body)).deliver).toBe(true);
});

it("a checked draft with delivery not ready reads 'Countersign' with the reason underneath", async () => {
  const deal = larkhall();
  vi.stubGlobal("fetch", withDelivery({ channel: null, ready: false, reason: "Sending isn't set up yet: the delivery service isn't connected" }));
  await act(async () => { render(<CaseView c={deal} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Draft reply" })[0]); });
  await act(async () => { flushPending(); });
  expect(screen.queryByRole("button", { name: /^Countersign and send/ })).toBeNull();
  expect(screen.getAllByRole("button", { name: /^Countersign: deal check/ }).length).toBeGreaterThan(0);
  expect(screen.getAllByText("Sending isn't set up yet: the delivery service isn't connected").length).toBeGreaterThan(0);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mark as dealt with" })); });
  await act(async () => { flushPending(); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Countersign: deal check/ })[0]); });
  await act(async () => { flushPending(); });
  expect(JSON.parse(String(calls("/api/decisions")[1]?.[1]?.body)).deliver).toBe(false);
});

it("a failed or malformed status response reads as not-ready, with no reason line", async () => {
  const deal = larkhall();
  vi.stubGlobal("fetch", withDelivery(new Error("down")));
  await act(async () => { render(<CaseView c={deal} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Draft reply" })[0]); });
  await act(async () => { flushPending(); });
  expect(screen.queryByRole("button", { name: /^Countersign and send/ })).toBeNull();
  expect(screen.queryByText(/delivery service/)).toBeNull();
});

it("an edited or unchecked draft stays 'Countersign' while the service is ready", async () => {
  const deal = larkhall();
  vi.stubGlobal("fetch", withDelivery({ channel: "telegram", ready: true, reason: "Telegram is connected" }));
  await act(async () => { render(<CaseView c={deal} />); });
  await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Draft reply" })[0]); });
  await act(async () => { flushPending(); });
  fireEvent.change(screen.getByRole("textbox", { name: "Draft reply to Maya" }), { target: { value: "Changed my mind" } });
  expect(screen.queryByRole("button", { name: /^Countersign and send/ })).toBeNull();
  expect(screen.getAllByRole("button", { name: /^Countersign: deal check/ }).length).toBeGreaterThan(0);
});

it("a catch saved earlier stays dealt with on revisit; a failed save keeps the catch open", async () => {
  const j = caseById("jordan-lee-tax-bill-check")!;
  const [a0, a1] = j.alerts;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => init?.method === "POST" ? Promise.reject(new Error("offline"))
    : new Response(JSON.stringify({ decisions: [{ item: `alert:${a0.id}`, note: "catch.resolved", persisted: true }] }))));
  await act(async () => { render(<CaseView c={j} />); });
  expect(screen.getByText(`Dealt with: ${a0.title}`)).toBeTruthy();
  const card = within(screen.getByRole("region", { name: a1.title }));
  await act(async () => { fireEvent.click(card.getByRole("button", { name: "Mark as dealt with" })); });
  await act(async () => { flushPending(); });
  expect(screen.getByRole("region", { name: a1.title })).toBeTruthy();
});

it("a catch resolved under the stored kind stays dealt with on revisit", async () => {
  const j = caseById("jordan-lee-tax-bill-check")!;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ decisions: [{ item: `alert:${j.alerts[0].id}`, kind: "catch.resolved", persisted: true }] }))));
  await act(async () => { render(<CaseView c={j} />); });
  expect(screen.getByText(`Dealt with: ${j.alerts[0].title}`)).toBeTruthy();
});

it("opens on the Receipts tab when initialTab says so, and the tab switch keeps the URL honest", async () => {
  const c = caseById("larkhall-receipts-chase")!;
  const data = JSON.parse(readFileSync("public/data/receipts.json", "utf8"));
  await act(async () => { render(<CaseView c={c} initialTab="receipts" receiptsData={{ data, proposals: [] }} />); });
  expect(screen.getByRole("button", { name: "Receipts" }).getAttribute("aria-current")).toBe("page");
  expect(screen.queryByText(/What Maya asked/)).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Receipts chase/ })); });
  expect(window.location.pathname).toBe("/cases/larkhall-receipts-chase");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Receipts" })); });
  expect(window.location.pathname).toBe("/cases/larkhall-receipts-chase/receipts");
});

it("a held bank_change catch releases when a signed-in reviewer names the number called (#479)", async () => {
  const posts: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    if (u === "/api/auth/session") return new Response(JSON.stringify({ authEnabled: true, user: { id: "u1", name: "Fiona", role: "reviewer" }, firmId: "f1" }));
    if (u === "/api/clients/larkhall/catches") return new Response(JSON.stringify([{ id: "bank_change.bluebell", kind: "bank_change", known_phone: "020 7946 0320", new_account: "99-99-99 99999999", supplier: "bluebell", invoice: "BCI-5549" }]));
    if (init?.method === "POST") { posts.push(init); return new Response(JSON.stringify({ persisted: true, decision: { kind: "bank_change.released" } })); }
    return new Response(JSON.stringify({ decisions: [] }));
  }));
  await act(async () => { render(<CaseView c={larkhall()} />); });
  const card = within(screen.getByRole("region", { name: /bank details 'changed'/ }));
  fireEvent.click(await card.findByRole("button", { name: "I called them, release the hold" }));
  fireEvent.change(card.getByLabelText(/number you called/), { target: { value: "020 7946 0320" } });
  fireEvent.change(card.getByLabelText(/What they confirmed/), { target: { value: "Migration is real, new account stands" } });
  fireEvent.click(card.getByRole("button", { name: "Release the hold" }));
  await act(async () => {});
  const body = posts.map((p) => JSON.parse(p.body as string)).find((b) => b.kind === "bank_change.released");
  // new_account comes from the live catch the route fetched, not the bundled one, so a rebuilt account never 409s forever.
  expect(body).toMatchObject({ catch_id: "bank_change.bluebell", client_id: "larkhall", phone_called: "020 7946 0320", new_account: "99-99-99 99999999" });
  expect(screen.getByText(/Hold released:/)).toBeTruthy();
});

it("the release control stays hidden with sign-in off", async () => {
  await act(async () => { render(<CaseView c={larkhall()} />); });
  expect(screen.queryByRole("button", { name: "I called them, release the hold" })).toBeNull();
});
