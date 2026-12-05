// Receipt drop-off: validate the model's narrow read, then pair it with a missing receipt.
// Money is compared in integer pence only; the model never decides a match.
const DAY_MS = 86400000;
export const WINDOW_DAYS = 3;

function toDay(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? t / DAY_MS : null;
}

export function parseReceiptFields(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const { amount_pence, date } = obj;
  if (!Number.isSafeInteger(amount_pence) || amount_pence <= 0) return null;
  if (toDay(date) === null) return null;
  return { amount_pence, date };
}

export function matchReceipt(parsed, missing) {
  if (!parsed || !Array.isArray(missing)) return null;
  const day = toDay(parsed.date);
  if (day === null) return null;
  const hits = missing.filter((m) => {
    const pence = m.amount_pence ?? m.pence ?? m.amount?.pence;
    const d = toDay(m.date);
    return pence === parsed.amount_pence && d !== null && Math.abs(d - day) <= WINDOW_DAYS;
  });
  if (hits.length > 1) return 'ambiguous';
  return hits[0] ?? null;
}
