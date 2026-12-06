// Checks a drafted reply: every £ amount and date must match a computed figure in deal.json.
import type { Deal } from "./deal";

export interface Unmatched { text: string; kind: "money" | "date" }
export interface CheckResult { ok: boolean; unmatched: Unmatched[]; matched: string[] }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONEY_RE = /-?£\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s?(k\b)?/gi;
const ISO_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const DMY_RE = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/gi;

/** Every money amount (pence, sign dropped) the deal lets a draft quote. */
function allowedPence(deal: Deal): number[] {
  const out: number[] = [];
  for (const f of deal.figures ?? []) out.push(f.pence);
  for (const f of deal.verdict?.figures ?? []) out.push(f.pence);
  for (const a of deal.alerts ?? []) {
    if (a.amount) out.push(a.amount.pence);
    for (const m of (a.title ?? "").matchAll(MONEY_RE)) {
      const n = Number(m[1].replace(/,/g, "") + (m[2] ?? ""));
      out.push(Math.round(n * (m[3] ? 100_000 : 100)));
    }
  }
  if (deal.series?.low_point) out.push(deal.series.low_point.pence);
  for (const sc of (deal as { scenarios?: { low_pence: number; extra_cash_pence: number }[] }).scenarios ?? [])
    out.push(sc.low_pence, sc.extra_cash_pence);
  return out.filter((p) => Number.isFinite(p)).map((p) => Math.abs(p));
}

/** Collect ISO dates anywhere inside a value (offer and alerts are scanned deeply). */
function collectDates(v: unknown, out: Set<string>): void {
  if (typeof v === "string") {
    for (const m of v.matchAll(ISO_RE)) out.add(m[0]);
    for (const m of v.matchAll(DMY_RE))
      if (m[3]) out.add(`${m[3]}-${String(MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`);
  } else if (Array.isArray(v)) {
    for (const x of v) collectDates(x, out);
  } else if (v && typeof v === "object") {
    for (const x of Object.values(v)) collectDates(x, out);
  }
}

function allowedDates(deal: Deal): Set<string> {
  const out = new Set<string>();
  collectDates(deal.offer, out);
  collectDates(deal.alerts, out);
  collectDates((deal as { flags?: unknown }).flags, out);
  collectDates((deal as { scenarios?: unknown }).scenarios, out);
  if (deal.series?.low_point?.date) out.add(deal.series.low_point.date);
  return out;
}

function moneyMatches(m: RegExpMatchArray, allowed: number[]): boolean {
  const whole = Number(m[1].replace(/,/g, ""));
  if (m[3]) {
    // £12k: nearest £1k; £4.3k: nearest £100 (the decimals given set the precision)
    const dp = m[2] ? m[2].length - 1 : 0;
    const k = Number(m[1].replace(/,/g, "") + (m[2] ?? ""));
    return allowed.some((p) => Number((p / 100_000).toFixed(dp)) === k);
  }
  if (m[2]) {
    const pence = Math.round(Number(m[1].replace(/,/g, "") + m[2]) * 100);
    return allowed.includes(pence);
  }
  return allowed.some((p) => Math.round(p / 100) === whole); // whole pounds: to the pound
}

export function checkDraft(draft: string, deal: Deal): CheckResult {
  const unmatched: Unmatched[] = [];
  const matched: string[] = [];
  const pence = allowedPence(deal);
  const dates = allowedDates(deal);

  const record = (ok: boolean, text: string, kind: Unmatched["kind"]) => {
    if (ok) matched.push(text);
    else unmatched.push({ text, kind });
  };

  for (const m of draft.matchAll(MONEY_RE)) record(moneyMatches(m, pence), m[0].trim(), "money");
  for (const m of draft.matchAll(ISO_RE)) record(dates.has(m[0]), m[0], "date");
  for (const m of draft.matchAll(DMY_RE)) {
    const mmdd = `${String(MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    const ok = [...dates].some((d) => (m[3] ? d === `${m[3]}-${mmdd}` : d.slice(5) === mmdd));
    record(ok, m[0].trim(), "date");
  }
  return { ok: unmatched.length === 0, unmatched, matched };
}
