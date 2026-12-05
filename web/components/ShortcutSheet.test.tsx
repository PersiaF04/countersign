import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ShortcutSheet from "./ShortcutSheet";

afterEach(cleanup);
const press = (key: string, target: Window | Element = window) => act(() => { fireEvent.keyDown(target, { key }); });

it("opens on ?, traps focus on Close, and closes on Esc back to where focus was", () => {
  render(<><button>before</button><ShortcutSheet setTab={vi.fn()} /></>);
  const before = screen.getByRole("button", { name: "before" });
  before.focus();
  press("?");
  const dialog = screen.getByRole("dialog", { name: /keyboard shortcuts/i });
  const close = screen.getByRole("button", { name: "Close" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: "Tab" });
  expect(document.activeElement).toBe(close);
  expect(dialog.textContent).toContain("Go to the Receipts tab");
  fireEvent.keyDown(close, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(before);
});

it("g then d / g then r switch tabs, and plain keys are ignored while typing", () => {
  const setTab = vi.fn();
  render(<><input aria-label="note" /><ShortcutSheet setTab={setTab} /></>);
  press("g"); press("r");
  expect(setTab).toHaveBeenLastCalledWith("receipts");
  press("g"); press("d");
  expect(setTab).toHaveBeenLastCalledWith("deal");
  press("d");
  expect(setTab).toHaveBeenCalledTimes(2);
  const field = screen.getByRole("textbox", { name: "note" });
  press("g", field); press("r", field); press("?", field);
  expect(setTab).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("dialog")).toBeNull();
});
