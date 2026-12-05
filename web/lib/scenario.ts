// What-if parsing and answers shared by /api/voice and /api/whatsapp. Answers come only
// from the engine's scenario table in deal.json, never from a model.
import type { Deal, Scenario } from "./deal";

export const gbp = (p: number) =>
  (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** True when the text asks a what-if about payment days or roast loss. */
export const isWhatIf = (q: string) => /what if|\b(30|60|90)\b|thirty|sixty|ninety|\d\s*days?\b|\b(a|one|two|three|\d)\s+months?\b|\d\s*(%|percent|per cent)/i.test(q);

export function parseQuestion(q: string): { payment_days: number; roast_loss: number } {
  const t = q.toLowerCase();
  const days = [...t.matchAll(/\b(\d{1,3})\s*days?\b/g)].at(-1);
  let payment_days = 60;
  if (days) payment_days = Number(days[1]);
  else if (/\b90\b|ninety|three months/.test(t)) payment_days = 90;
  else if (/\b30\b|thirty|a month|one month/.test(t)) payment_days = 30;
  else if (/\b60\b|sixty|two months/.test(t)) payment_days = 60;
  const pct = t.match(/(\d{1,3}(?:\.\d+)?)\s*(%|percent|per cent)/);
  return { payment_days, roast_loss: pct ? Number(pct[1]) / 100 : 0.15 };
}

export function findScenario(deal: Deal, q: string): Scenario | null {
  const want = parseQuestion(q);
  return (deal.scenarios ?? []).find(
    (s) => s.payment_days === want.payment_days && Math.abs(s.roast_loss - want.roast_loss) < 1e-9,
  ) ?? null;
}

export const NO_SCENARIO = "The engine has no scenario for that combination. Try 30, 60 or 90 days with 12, 15, 18 or 20% roast loss.";

export function answerFor(s: Scenario): string {
  const head = `If Steamline pays in ${s.payment_days} days with ${Math.round(s.roast_loss * 100)}% roast loss, your lowest balance is ${gbp(s.low_pence)} on ${day(s.low_date)}`;
  return s.extra_cash_pence > 0
    ? `${head}; you'd need ${gbp(s.extra_cash_pence)} extra to stay above your usual mid-month dip.`
    : `${head}; you wouldn't need any extra cash.`;
}
