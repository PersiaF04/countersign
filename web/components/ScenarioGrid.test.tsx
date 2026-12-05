import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import type { Scenario } from "../lib/deal";
import dealJson from "../public/data/deal.json";
import ScenarioGrid from "./ScenarioGrid";

const scenarios = dealJson.scenarios as Scenario[];
afterEach(cleanup);

it("renders every shipped scenario cell and highlights the current assumption", () => {
  render(<ScenarioGrid scenarios={scenarios} current={{ payment_days: 60, roast_loss: 0.15 }} />);
  expect(screen.getAllByRole("button")).toHaveLength(scenarios.length);
  const cur = screen.getByRole("button", { current: true });
  expect(cur.textContent).toBe("-£9,105");
});

function Synced() {
  const [cur, setCur] = useState({ payment_days: 60, roast_loss: 0.15 });
  return <><ScenarioGrid scenarios={scenarios} current={cur} onPick={setCur} /><button onClick={() => setCur({ payment_days: 90, roast_loss: 0.2 })}>slider</button></>;
}

it("expands a one-line readout from the shipped numbers, moves the highlight, and closes when the what-if moves away", () => {
  render(<Synced />);
  fireEvent.click(screen.getByRole("button", { name: /^30 days, 15% roast loss/ }));
  expect(screen.getByRole("status").textContent).toBe("At 30 days and 15% roast loss the low is £10,335.33 on 9 February.");
  expect(screen.getByRole("button", { current: true }).textContent).toBe("£10,335");
  fireEvent.click(screen.getByRole("button", { name: "slider" }));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("button", { current: true }).textContent).toBe("-£27,263");
});
