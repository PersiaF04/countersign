import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import TaxPot, { type TaxPotData } from "./TaxPot";

const row = (over: Partial<TaxPotData["rows"][0]> = {}) => ({
  date: "2026-11-27", pence: 115000, payer: "FPI SHOREDITCH FRAME CO JL-2026-078",
  set_aside_pence: 29900, rate: 0.26, pot_pence: 551478,
  working: "Profit to date £32,630.72 to £33,780.72: all in the basic rate; tax due £5,215.78 to £5,514.78, so put aside £299.00",
  sources: [{ file_id: "f-x", row: 3260, excerpt: "2026-11-27 FPI SHOREDITCH FRAME CO JL-2026-078 1150.00" }],
  ...over,
});

const pot = (over: Partial<TaxPotData> = {}): TaxPotData => ({
  client: "jordan-lee", check: "tax_pot", rows: [row()], pot_pence: 551478, ...over,
});

afterEach(cleanup);

it("names credits the manifest marked not income, so nothing counted out is hidden", () => {
  render(<TaxPot pot={pot({ not_income: [{ date: "2026-11-06", pence: 300000, payee: "FPI J LEE", source: { file_id: "f-y", row: 710 } }] })} />);
  expect(screen.getByText(/Not counted as income/)).toBeTruthy();
  expect(screen.getByText(/FPI J LEE £3,000\.00 \(6 Nov 2026\)/)).toBeTruthy();
});

it("renders no exclusion line when every credit counted", () => {
  render(<TaxPot pot={pot()} />);
  expect(screen.queryByText(/Not counted as income/)).toBeNull();
});
