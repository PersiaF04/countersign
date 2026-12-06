import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import ReceiptsTab, { channelState } from "./ReceiptsTab";
import { loadFirm } from "../lib/firm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows each item's intake from the engine, and each step with evidence opens its source", async () => {
  const json = readFileSync("public/data/receipts-jordan-lee.json", "utf8");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(json)));
  const open = vi.fn();
  render(<ReceiptsTab open={open} url="/data/receipts-jordan-lee.json" />);
  const ready = within(await screen.findByRole("list", { name: "Intake for SPLINECRAFT ASSETS (SPL-4510)" }));
  expect(ready.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "✓ Asked by Fiona 27 Nov 2026 (email) (done)",
    "✓ Received via email 1 Dec 2026 (done)",
    "✓ Matches the statement (done)",
    "○ Not approved (not yet)",
  ]);
  fireEvent.click(ready.getByRole("button", { name: "Received via email 1 Dec 2026" }));
  expect(open.mock.calls[0][0].sources[0]).toMatchObject({ attachment: "Splinecraft_SPL-4510.pdf" });
  const missing = within(screen.getByRole("list", { name: "Intake for SPLINECRAFT ASSETS (SPL-4698)" }));
  expect(missing.getByText("Not received")).toBeTruthy();
  expect(missing.getByText("Not matched")).toBeTruthy();
});

it("a receipts file with no lines asks for bank lines, once, without sample figures", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ items: [] }))));
  render(<ReceiptsTab open={() => {}} url="/data/receipts-new.json" />);
  expect(await screen.findByRole("heading", { name: "No bank lines yet" })).toBeTruthy();
  expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Upload bank lines", "/upload"]]);
  expect(screen.queryByRole("button")).toBeNull();
});

it("says where intake came from and lists receipts that came back with no queried payment", async () => {
  const json = readFileSync("public/data/receipts-jordan-lee.json", "utf8");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(json)));
  const open = vi.fn();
  render(<ReceiptsTab open={open} url="/data/receipts-jordan-lee.json" />);
  expect((await screen.findByText(/Intake read from the client's saved files, not live/)).textContent).toContain("Email (inbox not connected)");
  const back = within(screen.getByRole("region", { name: /Received, no queried payment/ }));
  expect(back.getAllByRole("listitem")).toHaveLength(JSON.parse(json).received_unmatched.length);
  fireEvent.click(back.getByRole("button", { name: "Pennine_Workstation_Invoice.pdf" }));
  expect(open.mock.calls[0][0].sources[0]).toMatchObject({ attachment: "Pennine_Workstation_Invoice.pdf" });
});

it("names each channel's live state from firm.json", () => {
  const f = loadFirm({ schemaVersion: 1, id: "x", name: "X", channels: ["whatsapp"], email: { inbound: { address: "in@x.test", status: "connected" } } });
  expect(channelState("email", f)).toBe("inbox in@x.test connected");
  expect(channelState("whatsapp", f)).toBe("connected for replies, receipts not read live yet");
  expect(channelState("telegram", f)).toBe("not connected");
});
