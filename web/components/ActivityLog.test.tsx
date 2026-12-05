import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ActivityLog, { DECISION_EVENT } from "./ActivityLog";

const respond = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const row = { item: "deal", action: "hold", by: "Fiona", note: "Phone Bluebell first", at: "2026-12-05T14:30:00.000Z" };

it("renders nothing, not even a heading, while the decision log is empty", async () => {
  respond({ store: "memory", durable: false, decisions: [], note: "Session-only: not durable." });
  const { container } = render(<ActivityLog />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(fetch).toHaveBeenCalledWith("/api/decisions", { cache: "no-store" });
  expect(container.innerHTML).toBe("");
  expect(screen.queryByText("Decision log")).toBeNull();
});

it("says the log store is not connected when the GET fails", async () => {
  respond({ error: "boom" }, 500);
  render(<ActivityLog />);
  expect(await screen.findByText(/Log store not connected/)).toBeTruthy();
});

it("shows each decision with its real n8n state and refetches when a decision is recorded", async () => {
  respond({ store: "memory", durable: false, decisions: [{ ...row, persisted: false, via: null, id: null, error: "N8N_DECISION_WEBHOOK not set: decision not saved" }] });
  render(<ActivityLog />);
  expect(await screen.findByText("Not saved to n8n: N8N_DECISION_WEBHOOK not set: decision not saved")).toBeTruthy();
  expect(screen.getByText("Phone Bluebell first")).toBeTruthy();

  respond({ store: "kv", durable: true, decisions: [{ ...row, action: "approve", persisted: true, via: "n8n", id: 7 }] });
  await act(async () => { window.dispatchEvent(new Event(DECISION_EVENT)); });
  expect(await screen.findByText("Saved to n8n #7")).toBeTruthy();
  expect(screen.getByText("Vercel KV")).toBeTruthy();
});
