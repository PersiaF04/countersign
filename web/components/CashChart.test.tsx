import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import deal from "../public/data/deal.json";
import type { Deal } from "../lib/deal";
import CashChart from "./CashChart";

test("the chart labels its lines directly and calls out the selected scenario's low", () => {
  render(<CashChart deal={deal as unknown as Deal} days={60} roast={0.15} dip={1_040_209} />);
  for (const t of ["60 days · 15%", "30 days", "Current books", "Low -£9,105 · 11 Mar", "Usual dip £10,402"]) expect(screen.getByText(t)).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Lowest -£9,105 on 11 Mar");
});
