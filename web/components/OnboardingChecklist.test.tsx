import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { checklist } from "../lib/onboarding";
import OnboardingChecklist from "./OnboardingChecklist";

afterEach(() => cleanup());

it("shows a new firm's steps with what blocks each, and no buttons", () => {
  render(<OnboardingChecklist steps={checklist({ reviewers: 0, clients: 0, casesOpened: false })} />);
  expect(screen.getByText("1 of 5 done")).toBeTruthy();
  expect(screen.getAllByText("To do")).toHaveLength(4);
  expect(screen.getByText(/needs reviewer sign-in/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("links the bank statement it read and the first case", () => {
  const bank = { file: "clients/larkhall/bank/2026-11.csv", row: 17 };
  render(<OnboardingChecklist steps={checklist({ reviewers: 1, clients: 1, bankStatement: bank, casesOpened: null, firstCaseHref: "/cases/a" })} />);
  expect(screen.getByRole("link", { name: "Read: 2026-11.csv" }).getAttribute("href")).toMatch(/samples\/keane-keith\/pack\/clients\/larkhall\/bank\/2026-11\.csv#L17$/);
  expect(screen.getByRole("link", { name: "Open the first checked case" }).getAttribute("href")).toBe("/cases/a");
  expect(screen.getByText("Not recorded")).toBeTruthy();
});
