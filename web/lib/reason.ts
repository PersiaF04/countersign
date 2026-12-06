// Why a case sits in its queue group, in one line built from the case data and checked like a draft.
import type { Case } from "./cases";
import type { Deal, Figure } from "./deal";
import { checkDraft } from "./figureCheck";

export type Group = "needs-you" | "ready" | "decided";

// Needs you: an alert to clear, a held payment, or something the evidence can't tell yet.
export const groupOf = (c: Case): Group =>
  c.status === "decided" ? "decided" : c.status === "on-hold" || c.alerts.length || c.cantTell.length ? "needs-you" : "ready";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fig = (c: Case, f: Figure | string) => (typeof f === "string" ? c.figures.find((x) => x.id === f) : f);
const restsOn = (c: Case) => c.verdict.figures.map((f) => fig(c, f)).find((f): f is Figure => !!f);

function draftReason(c: Case): [base: string, detail?: string] {
  const g = groupOf(c);
  if (g === "decided") return ["Signed off"];
  if (c.alerts.length) return [plural(c.alerts.length, "alert to clear", "alerts to clear"), c.alerts[0].title];
  if (c.cantTell.length) return [plural(c.cantTell.length, "thing I can't tell", "things I can't tell"), c.cantTell[0]];
  if (c.status === "on-hold") return ["Payment held"];
  const f = restsOn(c);
  return ["All checks passed", f && `rests on ${f.label}, ${f.display}`];
}

// The detail is only shown when every £ and date in it has a figure behind it.
export function reasonLine(c: Case): string {
  const [base, detail] = draftReason(c);
  if (!detail) return base;
  const line = `${base} · ${detail}`;
  return checkDraft(line, caseFigures(c)).ok ? line : base;
}

// Figures and alerts are the allowed £; dates inside a figure label count as sourced by that figure.
export const caseFigures = (c: Case) =>
  ({ figures: c.figures, verdict: { figures: c.verdict.figures.map((f) => fig(c, f)).filter(Boolean) }, alerts: c.alerts, flags: c.figures }) as unknown as Deal;
