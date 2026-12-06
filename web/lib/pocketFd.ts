// The pocket FD: a countersigned answer, spoken back, ending with the rule that changed it.
// The rule comes only from the case's own alert or catch data; with none, no line is added.
import type { Figure, Rule } from "./deal";
import type { Case } from "./cases";

export function ruleFor(c: Case): Rule | null {
  const fromAlert = c.alerts.find((a) => a.rule?.name)?.rule;
  const fromCatch = (c.raw as { rule?: Rule } | null)?.rule;
  return fromAlert ?? (fromCatch?.name ? fromCatch : null);
}

export const ruleLine = (r: Rule) => `The rule that changed it: ${r.name}.`;

export function composeReply(c: Case, signed: string): { text: string; rule: Rule | null } {
  const rule = ruleFor(c);
  const body = signed.trim();
  return { text: rule && !body.includes(rule.name) ? `${body}\n\n${ruleLine(rule)}` : body, rule };
}

/** The computed figures the case's answer rests on, each with its source. */
export function answerFigures(c: Case): Figure[] {
  const ids = new Set((c.verdict.figures as unknown[]).map((f) => (typeof f === "string" ? f : (f as Figure).id)));
  return c.figures.filter((f) => ids.has(f.id) && f.sources[0]);
}

/** What the client hears back: the verdict, its lead figure, the catch's amount and the rule. Engine data only. */
export function pocketAnswer(c: Case): { text: string; rule: Rule | null; figures: Figure[] } {
  const figures = answerFigures(c);
  const said = (t: string, f: Figure) => t.includes(f.display.replace(/\.00$/, ""));
  const lead = figures.find((f) => !said(c.verdict.headline, f));
  const caught = c.alerts.find((a) => a.rule?.name && a.amount);
  const parts = [`${c.verdict.headline}.`];
  if (lead) parts.push(`${lead.label}: ${lead.display}.`);
  if (caught?.amount) parts.push(`Also: ${caught.title}${said(parts.join(" ") + caught.title, caught.amount) ? "" : ` (${caught.amount.display})`}.`);
  return { ...composeReply(c, parts.join(" ")), figures: caught?.amount ? [...figures, caught.amount] : figures };
}
