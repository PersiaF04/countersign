// Server-side facts for the onboarding checklist (#209), read from the firm's files. Kept out of the client bundle.
import { CASES } from "../lib/cases";
import { firm } from "../lib/firm";
import type { OnboardingFacts } from "../lib/onboarding";

export const firmFacts = (): OnboardingFacts => ({
  reviewers: firm.reviewers.filter((p) => p.role === "reviewer").length,
  clients: new Set(CASES.map((c) => c.client.id)).size,
  bankStatement: CASES.flatMap((c) => c.figures.flatMap((f) => f.sources)).find((s) => s.file.includes("/bank/")),
  firstCaseHref: CASES[0] && `/cases/${CASES[0].id}`,
  casesOpened: false, // the browser fills this in on mount
});
