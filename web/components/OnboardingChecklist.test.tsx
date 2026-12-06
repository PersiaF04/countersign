import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OnboardingChecklist, { CaseVisit, ONBOARDING_EVENT } from "./OnboardingChecklist";

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

const bank = { file: "clients/larkhall/bank/2026-11.csv", row: 17 };
const fresh = { reviewers: 0, clients: 0, casesOpened: false };
const ready = { reviewers: 1, clients: 1, bankStatement: bank, casesOpened: false, firstCaseHref: "/cases/a" };

it("shows a new firm's steps with what blocks each", () => {
  render(<OnboardingChecklist facts={fresh} />);
  expect(screen.getByText("1 of 5 done")).toBeTruthy();
  expect(screen.getAllByText("To do")).toHaveLength(4);
  expect(screen.getByText(/needs reviewer sign-in/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("links the bank statement it read and the first case", () => {
  render(<OnboardingChecklist facts={ready} />);
  expect(screen.getByRole("link", { name: "Read: 2026-11.csv" }).getAttribute("href")).toMatch(/samples\/keane-keith\/pack\/clients\/larkhall\/bank\/2026-11\.csv#L17$/);
  expect(screen.getByRole("link", { name: "Open the first checked case" }).getAttribute("href")).toBe("/cases/a");
});

it("ticks the case step once a case page was opened, sending the step event then activated", () => {
  const sent: unknown[] = [];
  const on = (e: Event) => sent.push((e as CustomEvent).detail);
  window.addEventListener(ONBOARDING_EVENT, on);
  localStorage.setItem("countersign.onboarding.done", "firm,reviewer,client,bank");
  render(<CaseVisit />);
  render(<OnboardingChecklist facts={ready} />);
  window.removeEventListener(ONBOARDING_EVENT, on);
  expect(screen.getByText("5 of 5 done")).toBeTruthy();
  expect(sent).toEqual([{ name: "onboarding_step_completed", step: "case" }, { name: "activated" }]);
});

it("on the desk, skip is remembered and settings offers it back; a complete checklist leaves the desk", () => {
  const { unmount } = render(<OnboardingChecklist facts={fresh} onDesk />);
  fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
  expect(screen.queryByText("Getting started")).toBeNull();
  unmount();
  render(<OnboardingChecklist facts={fresh} onDesk />);
  expect(screen.queryByText("Getting started")).toBeNull();
  cleanup();
  render(<OnboardingChecklist facts={fresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Show it on the desk again" }));
  expect(localStorage.getItem("countersign.onboarding.skipped")).toBeNull();
  cleanup();
  localStorage.setItem("countersign.onboarding.case-opened", "1");
  render(<OnboardingChecklist facts={ready} onDesk />);
  expect(screen.queryByText("Getting started")).toBeNull();
});

it("without browser storage the case step says it is not recorded, and the skip lasts this page only", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("private mode"); });
  render(<OnboardingChecklist facts={ready} onDesk />);
  expect(screen.getByText("Not recorded")).toBeTruthy();
  expect(screen.getByText(/skip lasts this page only/)).toBeTruthy();
});
