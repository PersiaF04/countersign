// The pocket FD: a countersigned answer, spoken back, ending with the rule that changed it.
// The rule comes only from the case's own alert or catch data; with none, no line is added.
import type { Rule } from "./deal";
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
