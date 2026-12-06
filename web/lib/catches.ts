// Advise Level 3: what each case spotted that the client did not ask about, so the reviewer sees it first.
import type { Case } from "./cases";
import type { Alert, Source } from "./deal";

export interface Catch { alert: Alert; case: Case }

// Asked: the answer already uses the alert's amount, or the question back to the client draws on its sources.
export function isAsked(c: Case, a: Alert): boolean {
  const answer = new Set((c.verdict.figures as unknown[]).map((f) => (typeof f === "string" ? f : (f as { id: string }).id)));
  const q = (c.question as { source?: Source } | undefined)?.source?.file;
  return (!!a.amount && answer.has(a.amount.id)) || (!!q && !!a.sources?.some((s) => s.file === q));
}

// Held payments, then red before amber. Swap for the catch rank (#214) when it lands.
const SEVERITY: Record<string, number> = { red: 0, amber: 1 };
export const catchRank = ({ alert: a }: Catch) => (a.payment_held ? 0 : 10) + (SEVERITY[a.severity] ?? 2);

export const spottedNotAsked = (cases: Case[]): Catch[] =>
  cases
    .filter((c) => c.status !== "decided")
    .flatMap((c) => c.alerts.filter((a) => !isAsked(c, a)).map((alert) => ({ alert, case: c })))
    .sort((x, y) => catchRank(x) - catchRank(y) || (y.alert.amount?.pence ?? 0) - (x.alert.amount?.pence ?? 0));
