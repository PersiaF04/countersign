import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import deal from "../public/data/deal.json";
import type { Deal } from "../lib/deal";
import CashChart from "./CashChart";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test("the chart labels its lines directly and calls out the selected scenario's low", () => {
  render(<CashChart deal={deal as unknown as Deal} days={60} roast={0.15} dip={1_040_209} />);
  for (const t of ["60 days · 15%", "30 days", "Current books", "Low -£9,105 · 11 Mar", "Usual dip £10,402"]) expect(screen.getByText(t)).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Lowest -£9,105 on 11 Mar");
});

test("the previous test's chart was unmounted, so its animation cannot outlive the test", () => {
  expect(document.body.querySelector("svg")).toBeNull();
});

test("unmounting mid-animation cancels the pending frame and nothing fires afterwards", () => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  const errors = vi.spyOn(console, "error");
  const { rerender, unmount } = render(<CashChart deal={deal as unknown as Deal} days={60} roast={0.15} />);
  rerender(<CashChart deal={deal as unknown as Deal} days={30} roast={0.15} />);
  vi.advanceTimersByTime(16);
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  expect(errors).not.toHaveBeenCalled();
});
