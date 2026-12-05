import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import deal from "../public/data/deal.json";
import hughes from "../public/data/hughes.json";
import ClientCard from "./ClientCard";

afterEach(cleanup);

it("shows Larkhall's verdict, alert count and money at risk from deal.json", () => {
  render(<ClientCard c={{ name: "Larkhall Coffee Roasters", contact: "Maya Fernandes", href: "/", verdict: deal.verdict, alerts: deal.alerts }} />);
  expect(screen.getByText(deal.verdict.headline)).toBeTruthy();
  expect(screen.getByText("£4,324.00")).toBeTruthy();
  expect(screen.getByText("Yes, only if")).toBeTruthy();
  expect(screen.getByRole("link", { name: "BCI-5549.xml" }).getAttribute("href")).toContain("clients/larkhall/bills/e-invoices/BCI-5549.xml#L94");
  expect(screen.getByRole("link", { name: "Open Larkhall Coffee Roasters" }).getAttribute("href")).toBe("/");
});

it("shows Hughes's CIS over-deduction from hughes.json", () => {
  render(<ClientCard c={{ name: hughes.name, contact: hughes.contact, href: "/hughes", verdict: hughes.verdict, alerts: hughes.alerts }} />);
  expect(screen.getByText("£578.00")).toBeTruthy();
  expect(screen.getByText("1")).toBeTruthy();
  expect(screen.getByText("Action needed")).toBeTruthy();
});
