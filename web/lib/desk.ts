// The desk's one row per case: which section it sits in, the next step and the one figure it shows.
import type { Case, CaseKind } from "./cases";
import { ENGINE_CATCHES, isAsked, spottedNotAsked, type EngineCatch } from "./catches";
import type { Alert, Figure } from "./deal";
import { gbp } from "./scenario";

// heldByYou: this tab held the case (the engine sets on-hold for any alert, so status alone cannot say).
// catches/rank: the case's unasked catches and the engine rank (catches.json) of its first one.
export type DeskRow = Case & { heldByYou?: boolean; catches?: Alert[]; rank?: number };

export function deskRows<T extends Case>(cases: T[], engine: Record<string, EngineCatch[]> = ENGINE_CATCHES): (T & DeskRow)[] {
  const ranked = spottedNotAsked(cases, engine);
  return cases.map((c) => {
    const mine = ranked.flatMap((x, i) => (x.case.id === c.id ? [{ ...x, i }] : []));
    return { ...c, catches: mine.map((x) => x.alert), rank: mine[0]?.i };
  });
}

export const catchesOf = (c: DeskRow) => c.catches ?? c.alerts.filter((a) => !isAsked(c, a));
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
export function rowFigure(c: Case): { text: string; figure?: Figure } | null {
  const held = heldAlert(c);
  if (held?.amount) return { text: `${gbp(held.amount.pence)} on hold`, figure: held.amount };
  const a = c.alerts.find((x) => x.amount && ALERT_NOUN[x.id.split(".")[0]]);
  if (a) return { text: `${gbp(a.amount!.pence)} ${ALERT_NOUN[a.id.split(".")[0]]}`, figure: a.amount };
  const noun = KIND_NOUN[c.kind];
  return noun && c.atRisk > 0 ? { text: `${gbp(c.atRisk)} ${noun}` } : null;
}

export const heldPence = (rows: Case[]) => rows.reduce((n, c) => n + (heldAlert(c)?.amount?.pence ?? 0), 0);

// Held by you first, then the engine rank of the case's first catch, then open checks, then the earliest due date.
const urgency = (c: DeskRow) => (c.heldByYou ? -1 : c.rank ?? (c.alerts.length ? 1e6 : 2e6));
export const sortDesk = <T extends DeskRow>(rows: T[]) =>
  [...rows].sort((a, b) => urgency(a) - urgency(b) || (a.due ?? "9").localeCompare(b.due ?? "9") || b.atRisk - a.atRisk);
