import { expect, it } from "vitest";
import { checklist, onboardingEvents, STEPS } from "./onboarding";

const fresh = { reviewers: 0, clients: 0, casesOpened: false };
const bank = { file: "clients/larkhall/bank/2026-11.csv", row: 2 };

it("a new firm has only the firm step done", () => {
  expect(checklist(fresh).map((s) => s.state)).toEqual(["done", "todo", "todo", "todo", "todo"]);
});

it("ticks steps from the firm's files and keeps the bank statement's source", () => {
  const steps = checklist({ reviewers: 1, clients: 4, bankStatement: bank, casesOpened: null, firstCaseHref: "/cases/x" });
  expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "done", "unrecorded"]);
  expect(steps[3].source).toEqual(bank);
  expect(steps[4].href).toBe("/cases/x");
});

it("sends a step event per newly done step, and activated when the last step completes", () => {
  const before = checklist({ reviewers: 1, clients: 1, bankStatement: bank, casesOpened: false });
  const after = checklist({ reviewers: 1, clients: 1, bankStatement: bank, casesOpened: true });
  expect(onboardingEvents(before, after)).toEqual([
    { name: "onboarding_step_completed", step: STEPS[STEPS.length - 1].id },
    { name: "activated" },
  ]);
  expect(onboardingEvents(checklist(fresh), checklist({ ...fresh, reviewers: 1 }))).toEqual([{ name: "onboarding_step_completed", step: "reviewer" }]);
});
