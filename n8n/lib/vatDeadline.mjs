// UK VAT return deadline: 1 calendar month + 7 days after the period end.
// A period ending on a month's last day maps to the next month's last day
// (30 Nov -> 31 Dec -> 7 Jan), matching HMRC's published due dates.
// Dates are ISO YYYY-MM-DD, computed in UTC so no timezone drift.

export const NUDGE_DAYS = [14, 7, 2];
const DAY_MS = 86400000;

const parse = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`bad ISO date: ${iso}`);
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  if (new Date(t).getUTCDate() !== d) throw new Error(`bad ISO date: ${iso}`);
  return { y, m, d, t };
};
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function vatDue(periodEndISO) {
  const { y, m, d } = parse(periodEndISO);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const day = d === lastDay(y, m) ? lastDay(ny, nm) : Math.min(d, lastDay(ny, nm));
  return new Date(Date.UTC(ny, nm - 1, day) + 7 * DAY_MS).toISOString().slice(0, 10);
}

// Exact-day: nudge is true only when daysLeft is exactly 14, 7 or 2, so a
// daily run sends each nudge once. daysLeft is negative once the date passes.
export function nudgeFor(todayISO, dueISO) {
  const daysLeft = Math.round((parse(dueISO).t - parse(todayISO).t) / DAY_MS);
  return { daysLeft, nudge: NUDGE_DAYS.includes(daysLeft) };
}
