import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ReceiptsTab from "./ReceiptsTab";
import { LoadError, PageSkeleton } from "./States";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("page skeleton is a labelled status with decorative blocks only", () => {
  render(<PageSkeleton label="Loading deal check" />);
  expect(screen.getByRole("status").textContent).toBe("Loading deal check");
  expect(document.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
});

it("load error is an alert with its title, detail and a retry", () => {
  const retry = vi.fn();
  render(<LoadError title="Couldn't load the deal check" detail="Could not load deal.json (404)" retry={retry} />);
  expect(screen.getByRole("alert").textContent).toContain("Could not load deal.json (404)");
  screen.getByRole("button", { name: "Retry" }).click();
  expect(retry).toHaveBeenCalled();
});

it("receipts tab shows skeletons while loading, then the engine command when receipts.json is absent", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("", { status: 404 }))));
  render(<ReceiptsTab open={() => {}} />);
  expect(screen.getByRole("status").textContent).toBe("Loading receipts");
  await waitFor(() => screen.getByText("No receipts data — run the engine"));
  expect(screen.getByText("python -m engine.receipts")).toBeTruthy();
});
