// The desk's one row per case: which section it sits in, the next step and the one figure it shows.
import type { Case, CaseKind } from "./cases";
import { catchRank, isAsked } from "./catches";
import { gbp } from "./scenario";

// heldByYou: this tab held the case (the engine sets on-hold for any alert, so status alone cannot say).
export type DeskRow = Case & { heldByYou?: boolean };

export const catchesOf = (c: Case) => c.alerts.filter((a) => !isAsked(c, a));
export const heldAlert = (c: Case) => c.alerts.find((a) => a.payment_held);
export const isHeld = (c: DeskRow) => !!heldAlert(c) || !!c.heldByYou;
// Needs you: money is held, or something the client did not ask about has to be raised before signing.
export const needsYou = (c: DeskRow) => isHeld(c) || c.alerts.length > 0;

const firstName = (c: Case) => c.client.contact.split(" ")[0];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function nextStep(c: DeskRow): string {
  const held = heldAlert(c);
  if (held?.known_phone) return `Call ${cap(held.id.split(".")[1] ?? "the supplier")} on the number on file`;
  if (isHeld(c)) return "Decide on the held payment";
  if (c.alerts.some((a) => a.id.startsWith("assistant."))) return `Ask ${firstName(c)}, not the assistant`;
  if (catchesOf(c).length) return `Tell ${firstName(c)} before you countersign`;
  if (c.alerts.length) return "Clear the check before you reply";
  return c.kind === "deal-check" ? "Review the draft" : "Review and countersign";
}

// Each figure names what its money is, so no two figures with different meanings read alike.
const ALERT_NOUN: Record<string, string> = { deposit: "deposit", assistant: "to confirm", cis: "to refund" };
const KIND_NOUN: Partial<Record<CaseKind, string>> = { "receipts-chase": "without receipts", "vat-check": "VAT to add" };
export function rowFigure(c: Case): string | null {
  const held = heldAlert(c);
  if (held?.amount) return `${gbp(held.amount.pence)} on hold`;
  const a = c.alerts.find((x) => x.amount && ALERT_NOUN[x.id.split(".")[0]]);
  if (a) return `${gbp(a.amount!.pence)} ${ALERT_NOUN[a.id.split(".")[0]]}`;
  const noun = KIND_NOUN[c.kind];
  return noun && c.atRisk > 0 ? `${gbp(c.atRisk)} ${noun}` : null;
}

export const heldPence = (rows: Case[]) => rows.reduce((n, c) => n + (heldAlert(c)?.amount?.pence ?? 0), 0);

// Held money first, then the case's most urgent catch (catches.ts rank), then the earliest due date.
const urgency = (c: DeskRow) => Math.min(c.heldByYou ? 0 : 99, ...catchesOf(c).map((alert) => catchRank({ alert, case: c })));
export const sortDesk = <T extends DeskRow>(rows: T[]) =>
  [...rows].sort((a, b) => urgency(a) - urgency(b) || (a.due ?? "9").localeCompare(b.due ?? "9") || b.atRisk - a.atRisk);
