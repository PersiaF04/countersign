import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import data from "../public/data/hughes.json";
import HughesView, { type Hughes } from "./HughesView";

afterEach(cleanup);

it("shows the engine verdict and opens each hero figure's real sources", () => {
  render(<HughesView data={data as Hughes} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(data.verdict.headline);
  for (const id of data.verdict.figures) {
    const f = data.figures.find((x) => x.id === id)!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${f.label.replace(/[()%]/g, ".")}`) }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(f.display)).toBeTruthy();
    expect(within(dlg).getAllByRole("link")).toHaveLength(f.sources.length);
    fireEvent.click(within(dlg).getByRole("button", { name: "Close" }));
  }
});

it("timeline steps come from the check data and open their evidence", () => {
  render(<HughesView data={data as Hughes} />);
  fireEvent.click(screen.getByRole("button", { name: "Sources for Check Sam's registered rate" }));
  expect(within(screen.getByRole("dialog")).getAllByRole("link")).toHaveLength(data.alerts[0].sources.length);
  expect(screen.getByText(data.cis.map((c) => `${c.invoice} 30%`).join(", "))).toBeTruthy();
});
