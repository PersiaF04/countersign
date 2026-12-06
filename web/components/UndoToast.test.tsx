import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import UndoToast from "./UndoToast";
import { queueWithUndo, showToast } from "../lib/toast";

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
