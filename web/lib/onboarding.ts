// Onboarding checklist (#209): the steps are a data table, each ticked from what the firm's files already show.
// Nothing here writes. The case visit and skip are kept in the browser (components/OnboardingChecklist.tsx).
import type { Source } from "./deal";

export interface OnboardingFacts {
  reviewers: number;
  clients: number;
  bankStatement?: Source;
  firstCaseHref?: string;
  casesOpened: boolean | null; // null: no store records it yet
}
export type StepState = "done" | "todo" | "unrecorded";
export interface Step { id: string; label: string; state: StepState; source?: Source; href?: string; blocked?: string }

export const STEPS: { id: string; label: string; state: (f: OnboardingFacts) => StepState; blocked?: string }[] = [
  { id: "firm", label: "Firm created", state: () => "done" },
  { id: "reviewer", label: "Add a reviewer", state: (f) => (f.reviewers ? "done" : "todo"), blocked: "Adding one needs reviewer sign-in (#208)." },
  { id: "client", label: "Add a client", state: (f) => (f.clients ? "done" : "todo"), blocked: "Adding one needs the firm store (#211)." },
  { id: "bank", label: "Upload a bank statement", state: (f) => (f.bankStatement ? "done" : "todo"), blocked: "Uploading needs file storage (#211)." },
  { id: "case", label: "Open your first checked case", state: (f) => (f.casesOpened === null ? "unrecorded" : f.casesOpened ? "done" : "todo"), blocked: "Kept in this browser only: a firm-wide record needs an events store." },
];

export function checklist(f: OnboardingFacts): Step[] {
  return STEPS.map((s) => ({
    id: s.id, label: s.label, state: s.state(f), blocked: s.blocked,
    source: s.id === "bank" ? f.bankStatement : undefined,
    href: s.id === "case" ? f.firstCaseHref : undefined,
  }));
}

export type OnboardingEvent = { name: "onboarding_step_completed"; step: string } | { name: "activated" };

/** Events to send when the checklist moves from `before` to `after`; the last step completing sends `activated`. */
export function onboardingEvents(before: Step[], after: Step[]): OnboardingEvent[] {
  const was = new Set(before.filter((s) => s.state === "done").map((s) => s.id));
  const out: OnboardingEvent[] = after.filter((s) => s.state === "done" && !was.has(s.id)).map((s) => ({ name: "onboarding_step_completed", step: s.id }));
  const last = STEPS[STEPS.length - 1].id;
  if (out.some((e) => e.name === "onboarding_step_completed" && e.step === last)) out.push({ name: "activated" });
  return out;
}

// ---- Firm-wide record (#458): POST /api/onboarding {step, case?} and GET /api/onboarding (docs/api.md). ----

/** The step ids POST /api/onboarding accepts, in checklist order. */
export const STEP_IDS: readonly string[] = STEPS.map((s) => s.id);

/** POST body: `step` is one of STEP_IDS; `case` names a case the caller just opened (a `case_open` audit row each time). */
export interface OnboardingRequest { step: string; case?: string }
/** Both methods answer with the firm's record. `recorded: false` means sign-in is off and nothing is kept server-side. */
export interface OnboardingState { recorded: boolean; steps: { id: string; at: string }[]; activated: string | null }

type Row = { action: string; target: string; at: string };

/** The firm's record from its audit rows (any order): each step's first completion, and when it was activated. */
export function onboardingState(rows: Row[], recorded = true): OnboardingState {
  const first = new Map<string, string>();
  let activated: string | null = null;
  for (const r of [...rows].sort((a, b) => a.at.localeCompare(b.at))) {
    if (r.action === "onboarding_step_completed" && STEP_IDS.includes(r.target) && !first.has(r.target)) first.set(r.target, r.at);
    if (r.action === "activated") activated ??= r.at;
  }
  return { recorded, steps: STEP_IDS.filter((id) => first.has(id)).map((id) => ({ id, at: first.get(id)! })), activated };
}
