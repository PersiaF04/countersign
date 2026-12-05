import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Deal } from "../lib/deal";
import dealJson from "../public/data/deal.json";
import receiptsJson from "../public/data/receipts.json";
import CommandPalette, { match } from "./CommandPalette";
import ShortcutSheet from "./ShortcutSheet";

const deal = dealJson as unknown as Deal;
const props = () => ({ deal, open: vi.fn(), closeDrawer: vi.fn(), setTab: vi.fn(), decide: vi.fn(), busy: false });
const input = () => screen.getByRole("combobox", { name: /jump to a figure/i });
const type = (q: string) => fireEvent.change(input(), { target: { value: q } });
const key = (k: string) => fireEvent.keyDown(input(), { key: k });

beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(receiptsJson)))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("matches substrings above scattered letters and rejects non-matches", () => {
  expect(match("hold", "Hold payment")).toBeGreaterThan(match("hpt", "Hold payment")!);
  expect(match("cash low", "Lowest cash with the deal")).not.toBeNull();
  expect(match("xyz", "Hold payment")).toBeNull();
});

it("opens on Ctrl+K and Cmd+K, navigates with arrows, closes on Esc and returns focus to the trigger", async () => {
  render(<CommandPalette {...props()} />);
  const trigger = screen.getByRole("button", { name: /jump to/i });
  trigger.focus();
  await act(async () => { fireEvent.keyDown(window, { key: "k", ctrlKey: true }); });
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(document.activeElement).toBe(input());
  expect(input().getAttribute("aria-activedescendant")).toBe("cmdk-0");
  key("ArrowDown");
  expect(input().getAttribute("aria-activedescendant")).toBe("cmdk-1");
  key("ArrowUp"); key("ArrowUp");
  expect(screen.getAllByRole("option").at(-1)?.getAttribute("aria-selected")).toBe("true");
  key("End");
  expect(screen.getAllByRole("option").at(-1)?.getAttribute("aria-selected")).toBe("true");
  key("Home");
  expect(input().getAttribute("aria-activedescendant")).toBe("cmdk-0");
  key("Tab");
  expect(document.activeElement).toBe(input());
  key("Escape");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  await act(async () => { fireEvent.keyDown(window, { key: "k", metaKey: true }); });
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("runs actions through the same handlers the buttons use", async () => {
  const p = props();
  render(<CommandPalette {...p} />);
  const run = async (q: string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /jump to/i })); }); type(q); key("Enter"); };
  await run("approve deal");
  expect(p.decide).toHaveBeenLastCalledWith("approve");
  await run("hold payment");
  expect(p.decide).toHaveBeenLastCalledWith("hold", "alert:phish.bluebell");
  await run("switch receipts");
  expect(p.setTab).toHaveBeenLastCalledWith("receipts");
  expect(p.closeDrawer).toHaveBeenCalledTimes(3);
});

it("never records a decision from an empty or loose query", async () => {
  const p = props();
  render(<CommandPalette {...p} />);
  for (const q of ["", "deal", "payment"]) {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /jump to/i })); });
    type(q); key("Enter");
  }
  expect(p.decide).not.toHaveBeenCalled();
});

it("lists figures, flags and receipts from the loaded data", async () => {
  render(<CommandPalette {...props()} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /jump to/i })); });
  const labels = () => screen.getAllByRole("option").map((o) => o.textContent);
  type(deal.figures[0].label);
  expect(labels()[0]).toContain(deal.figures[0].display);
  type(deal.flags![0].title);
  expect(labels()[0]).toContain("Flag");
  type(receiptsJson.items[0].supplier);
  expect(labels().some((l) => l?.startsWith("Receipt"))).toBe(true);
});

it("Ctrl+K from the shortcut sheet closes it and opens the palette on top", async () => {
  render(<><CommandPalette {...props()} /><ShortcutSheet setTab={vi.fn()} /></>);
  await act(async () => { fireEvent.keyDown(window, { key: "?" }); });
  await act(async () => { fireEvent.keyDown(screen.getByRole("button", { name: "Close" }), { key: "k", ctrlKey: true }); });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(document.activeElement).toBe(input());
});
