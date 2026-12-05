import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dealJson from "../public/data/deal.json";
import MayaView from "./MayaView";

let decision: unknown = { persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved" };
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
  new Response(JSON.stringify(url === "/data/deal.json" ? dealJson : decision)));

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockClear(); });

it("renders a messaging view from Fiona (via her agent) with one Call Fiona CTA and real deal.json data", async () => {
  render(<MayaView />);
  expect(await screen.findByText(dealJson.question_for_maya.text)).toBeTruthy();
  expect(screen.getAllByText("Fiona (via her agent)").length).toBeGreaterThan(0);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Yes, only if these conditions are met/);
  expect(screen.getAllByRole("listitem")).toHaveLength(dealJson.verdict.conditions.length);
  expect(screen.getByText(/checking a change of bank details/)).toBeTruthy();
  const callCta = screen.getByRole("button", { name: "Call Fiona" });
  expect(callCta.getAttribute("href")).toMatch(/^tel:/);
});

it("posts Maya's written reply to /api/decisions and reports honestly when it is not saved", async () => {
  render(<MayaView />);
  fireEvent.click(await screen.findByText("Reply in writing instead"));
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "About 16%, 300 kg a week" } });
  fireEvent.click(screen.getByRole("button", { name: "Send to Fiona" }));
  expect((await screen.findByRole("status")).textContent).toMatch(/^Not saved/);
  const [, init] = fetchMock.mock.calls.find(([u]) => u === "/api/decisions")!;
  expect(JSON.parse(String(init?.body))).toEqual({ item: "question_for_maya", action: "edit", by: "Maya", note: "About 16%, 300 kg a week" });

  decision = { persisted: true, via: "n8n", id: 7 };
  fireEvent.click(screen.getByRole("button", { name: "Send to Fiona" }));
  expect(await screen.findByText("Saved for Fiona's team.")).toBeTruthy();
});
