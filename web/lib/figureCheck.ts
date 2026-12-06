// Checks a drafted reply: every £ amount and date must match a computed figure in deal.json.
import type { Deal } from "./deal";

export interface Unmatched { text: string; kind: "money" | "date" }
export interface CheckResult { ok: boolean; unmatched: Unmatched[]; matched: string[] }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONEY_RE = /-?£\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s?(k\b)?/gi;
// Whole month words only, so "3 decades" or "market 5" are not dates.
const MON = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b`;
const ORD = "(?:st|nd|rd|th)?";
// A trailing year ("11 Dec 2027", "Dec 9, 2027") is 19xx/20xx and not the start of another date, so
// "11 Dec, 1400 kg" or "11 Dec 2027-01-11" keep their own figures. A full stop is crossed only after an
// abbreviated month ("11 Dec. 2027"), never after "December" or a day, where it ends a sentence.
const YEAR_TAIL = String.raw`,?\s+((?:19|20)\d{2})\b(?![/.-]\d)`;
const YEAR = `(?:${YEAR_TAIL})?`;
const ABBR_YEAR = String.raw`(?:(?:(?<=\b[a-z]{3,4})\.)?${YEAR_TAIL})?`;
// A numeric date is not inside a run like 1.2.3.4; a hyphen may join two dates (11/01/2027-11/01/2028).
const NOT_RUN = String.raw`(?<![\d/.])`;
// One regex tried left to right, so each date is read once: ISO 2026-12-09 | numeric 9/12/2026, 09.12.26,
// 9-12-2026 (always UK DD/MM, never US MM/DD) | 9th December 2026, 9 Dec | December 9th, 2026. A leading
// weekday ("Wednesday 9 Dec") sits outside the match. Plain years and ordinals ("3rd party") never match.
const DATE_RE = new RegExp(
  // ISO keeps a filename time with it ("2026-12-03-19-12-00"), so the time is never read as 19/12/00.
  String.raw`\b(\d{4})-(\d{2})-(\d{2})(?:[-T]\d{2}[-:]\d{2}(?:[-:]\d{2})?)?\b` +
    String.raw`|${NOT_RUN}\b(\d{1,2})([/.-])(\d{1,2})\5(\d{4}|\d{2})\b(?![/.]\d)` +
    String.raw`|\b(\d{1,2})${ORD}\s+(?:of\s+)?${MON}${ABBR_YEAR}` +
    String.raw`|\b${MON}\.?\s+(\d{1,2})${ORD}\b${YEAR}`,
  "gi",
);

interface FoundDate { text: string; year?: string; mmdd: string }

/** Every date written in `s`, as an optional year plus MM-DD; impossible numeric dates (13/13/26) are skipped. */
function findDates(s: string): FoundDate[] {
  const out: FoundDate[] = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  const mon = (w: string) => MONTHS.indexOf(w.toLowerCase().slice(0, 3)) + 1;
  for (const m of s.matchAll(DATE_RE)) {
    let year: string | undefined, month: number, day: number;
    if (m[1]) [year, month, day] = [m[1], Number(m[2]), Number(m[3])];
    else if (m[4]) [year, month, day] = [m[7].length === 2 ? `20${m[7]}` : m[7], Number(m[6]), Number(m[4])];
    else if (m[8]) [year, month, day] = [m[10], mon(m[9]), Number(m[8])];
    else [year, month, day] = [m[13], mon(m[11]), Number(m[12])];
    if (m[4] && (month < 1 || month > 12 || day < 1 || day > 31)) continue;
    out.push({ text: m[0].trim(), year, mmdd: `${pad(month)}-${pad(day)}` });
  }
  return out;
}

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

/** Collect dates with a year anywhere inside a value, as YYYY-MM-DD (offer and alerts are scanned deeply). */
function collectDates(v: unknown, out: Set<string>): void {
  if (typeof v === "string") {
    for (const d of findDates(v)) if (d.year) out.add(`${d.year}-${d.mmdd}`);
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
  // A date with no year ("9 Dec") matches any checked date on that day and month.
  for (const d of findDates(draft))
    record([...dates].some((c) => (d.year ? c === `${d.year}-${d.mmdd}` : c.slice(5) === d.mmdd)), d.text, "date");
  return { ok: unmatched.length === 0, unmatched, matched };
}
