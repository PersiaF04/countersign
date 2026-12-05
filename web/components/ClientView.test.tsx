import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { caseById, casesFor } from "../lib/cases";
import { REVIEWER } from "../lib/firm";
import ClientView from "./ClientView";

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
