import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { casesFor, type Case } from "../lib/cases";
import ClientCard, { worstStatus } from "./ClientCard";

afterEach(cleanup);

const card = (id: string) => {
  const cases = casesFor(id);
  render(<ClientCard client={cases[0].client} cases={cases} />);
};

it("shows Larkhall's case count, money at risk summed from atRisk, and its source", () => {
  card("larkhall");
  expect(screen.getByRole("heading", { name: "Larkhall Coffee Roasters" })).toBeTruthy();
  expect(screen.getAllByText("£4,324.00").length).toBeGreaterThan(0);
  expect(screen.getByText("On hold")).toBeTruthy();
  expect(screen.getByText(casesFor("larkhall")[0].verdict.headline)).toBeTruthy();
  expect(screen.getByText(/^Show where £5,555.33 comes from/)).toBeTruthy();
  expect(screen.getByText(/^VAT return/).textContent).toMatch(/· £828\.13/);
  expect(screen.getAllByRole("link").length).toBeGreaterThan(5);
  expect(screen.getByRole("link", { name: "BCI-5549.xml" }).getAttribute("href")).toContain("clients/larkhall/bills/e-invoices/BCI-5549.xml#L94");
  expect(screen.getByRole("link", { name: "View client Larkhall Coffee Roasters" }).getAttribute("href")).toBe("/cases/larkhall-deal-check");
});

it("shows Hughes's CIS over-deduction and opens its case", () => {
  card("hughes");
  expect(screen.getAllByText("£578.00").length).toBeGreaterThan(0);
  expect(screen.getByText("1")).toBeTruthy();
  expect(screen.getByRole("link", { name: /View client/ }).getAttribute("href")).toBe("/cases/hughes-cis-check");
});

it("ranks on-hold above needs-review above decided", () => {
  const as = (...s: Case["status"][]) => s.map((status) => ({ status }) as Case);
  expect(worstStatus(as("decided", "needs-review"))).toBe("needs-review");
  expect(worstStatus(as("needs-review", "on-hold", "decided"))).toBe("on-hold");
  expect(worstStatus(as("decided"))).toBe("decided");
});
