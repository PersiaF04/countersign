import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import UndoToast from "./UndoToast";
import { toastMotion } from "../lib/motion";
import { queueWithUndo, showToast } from "../lib/toast";

// Reduced motion: toasts leave at once, so the queue timing below is exact.
let reduced = true;
vi.mock("motion/react", async (orig) => ({
  ...(await orig<typeof import("motion/react")>()),
  useReducedMotion: () => reduced,
}));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { act(() => { vi.runAllTimers(); }); cleanup(); vi.useRealTimers(); });

it("runs the queued action only after the undo window", () => {
  const run = vi.fn();
  render(<UndoToast />);
  act(() => { queueWithUndo("Approve", run); });
  expect(screen.getByText("Approve queued — undo for 5 s")).toBeTruthy();
  act(() => { vi.advanceTimersByTime(4999); });
  expect(run).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(1); });
  expect(run).toHaveBeenCalledOnce();
  expect(screen.queryByText(/queued/)).toBeNull();
  act(() => { showToast({ text: "Approve: Saved via n8n #42", tone: "ok" }); });
  expect(screen.getByText("Approve: Saved via n8n #42")).toBeTruthy();
});

it("Undo cancels cleanly: the action never runs", () => {
  const run = vi.fn();
  const onUndo = vi.fn();
  render(<UndoToast />);
  act(() => { queueWithUndo("Hold", run, onUndo); });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  act(() => { vi.advanceTimersByTime(10000); });
  expect(run).not.toHaveBeenCalled();
  expect(onUndo).toHaveBeenCalledOnce();
  expect(screen.queryByText(/queued/)).toBeNull();
});

it("leaving the page sends what is still queued instead of dropping it", () => {
  const run = vi.fn();
  render(<UndoToast />);
  act(() => { queueWithUndo("Approve", run); });
  act(() => { window.dispatchEvent(new Event("pagehide")); });
  expect(run).toHaveBeenCalledOnce();
  expect(screen.queryByText(/queued/)).toBeNull();
  act(() => { vi.advanceTimersByTime(10000); });
  expect(run).toHaveBeenCalledOnce();
});

it("the toast springs in without overshoot, and stays put under reduced motion", () => {
  const m = toastMotion(false);
  expect(m.animate?.transition.y).toMatchObject({ type: "spring", bounce: 0 });
  expect(m.animate?.transition.opacity.duration).toBeLessThanOrEqual(0.25);
  expect(toastMotion(true)).toEqual({});
});

it("a toast fading out is inert: Undo can't fire after sending, and focus leaves it", () => {
  reduced = false;
  const run = vi.fn();
  render(<UndoToast />);
  act(() => { queueWithUndo("Approve", run); });
  const undo = screen.getByRole("button", { name: "Undo" });
  undo.focus();
  act(() => { vi.advanceTimersByTime(5000); });
  expect(run).toHaveBeenCalledOnce();
  expect(undo.closest("[inert]")).not.toBeNull();
  expect(document.activeElement).not.toBe(undo);
  reduced = true;
});
