import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Deal } from "../lib/deal";
import dealJson from "../public/data/deal.json";
import AgentRun from "./AgentRun";

const deal = () => structuredClone(dealJson) as unknown as Deal;
const fetchMock = vi.fn(async (url: string) =>
  new Response(JSON.stringify(url === "/api/hold" ? { logged: true, id: 1, via: "test" } : { status: "ok", draft: "Hi Maya", matched: [], unmatched: [] })));
const calls = (url: string) => fetchMock.mock.calls.filter(([u]) => u === url).length;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); fetchMock.mockClear(); });

// Regression for #36: the pipeline re-ran (and re-posted the n8n hold) whenever the parent passed a new deal object.
it("posts /api/hold exactly once per mount, not on an interval or re-render", async () => {
  const { rerender } = render(<AgentRun deal={deal()} />);
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(calls("/api/hold")).toBe(1);
  expect(calls("/api/draft")).toBe(1);

  for (let i = 0; i < 5; i++) {
    rerender(<AgentRun deal={deal()} />);
    await act(() => vi.advanceTimersByTimeAsync(9_000));
  }
  expect(calls("/api/hold")).toBe(1);
});

it("starts collapsed to one summary line and expands the steps in place", async () => {
  render(<AgentRun deal={deal()} />);
  await act(() => vi.advanceTimersByTimeAsync(9_000));
  const toggle = screen.getByRole("button", { name: /^Agent run: 9 checks · \d+ needs? a person — see run$/ });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(document.getElementById("ar-steps")?.hidden).toBe(true);
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById("ar-steps")?.hidden).toBe(false);
});

it("shows one line per step with no step numbers; evidence chips appear only once a step is opened", async () => {
  const { container } = render(<AgentRun deal={deal()} />);
  await act(() => vi.advanceTimersByTimeAsync(9_000));
  fireEvent.click(screen.getByRole("button", { name: /see run/ }));
  expect([...container.querySelectorAll("li *")].some((e) => /^0[1-9]$/.test(e.textContent ?? ""))).toBe(false);
  const file = (deal() as Deal & { inbox: { imported: { file: string }[] } }).inbox.imported[0].file.split("/").pop()!;
  expect(container.textContent).not.toContain(file);
  const read = screen.getByRole("button", { name: /Read client files/ });
  expect(read.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(read);
  expect(read.getAttribute("aria-expanded")).toBe("true");
  expect(container.textContent).toContain(file);
});
