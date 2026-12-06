import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import ReceiptsTab from "./ReceiptsTab";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const files: Record<string, string> = Object.fromEntries(["receipts", "intake-larkhall"].map((f) => [`/data/${f}.json`, readFileSync(`public/data/${f}.json`, "utf8")]));

it("shows the engine's proposals once, opens the original file, and approves or rejects through /api/decisions", async () => {
  const posts: { item: string; action: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== "/api/decisions") return new Response(files[url], { status: files[url] ? 200 : 404 });
    posts.push(JSON.parse(String(init!.body)));
    return new Response(JSON.stringify({ persisted: true, via: "kv" }));
  }));
  const open = vi.fn();
  render(<ReceiptsTab open={open} url="/data/receipts.json" />);
  const section = within((await screen.findByRole("heading", { name: /Intake proposals/ })).closest("section")!);
  expect(section.getByText(/Recorded replay/)).toBeTruthy();
  expect(section.getAllByText(/Same amount to the penny/)).toHaveLength(2);
  expect(screen.queryByRole("button", { name: /Approve receipt q3/ })).toBeNull();

  fireEvent.click(section.getAllByRole("button", { name: "Open receipt (whatsapp)" })[0]);
  expect(open.mock.calls[0][0].sources[0].file).toMatch(/00000009-PHOTO-2026-12-02-07-42-10\.jpg$/);

  vi.useFakeTimers();
  fireEvent.click(section.getByRole("button", { name: "Approve match Vauxhall Packaging Co £68.40" }));
  await act(async () => { await vi.runAllTimersAsync(); });
  fireEvent.click(section.getByRole("button", { name: "Reject match London Barista Supply £126.00" }));
  await act(async () => { await vi.runAllTimersAsync(); });
  const ids = JSON.parse(files["/data/intake-larkhall.json"]).proposals.map((p: { match_id: string }) => `receipt:${p.match_id}`);
  expect(posts.map((p) => [p.item, p.action])).toEqual([[ids[0], "approve"], [ids[1], "reject"]]);
  expect(section.getByText("Approved: Saved via kv")).toBeTruthy();
  expect(section.getByText("Rejected: Saved via kv")).toBeTruthy();
});
