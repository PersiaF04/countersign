// Daily cash watch: lowest forecast balance in the next N days. Balances are integer pence.
// `series` is deal.json's `series`: { dates: ISO[], with_deal?: pence[], without_deal: pence[] }.

export const seriesKey = (series) => (Array.isArray(series?.with_deal) ? "with_deal" : "without_deal");

// Lowest balance in the `days` forecast days starting at the first date >= fromISO.
// Returns { value_pence, date } or null when the window is empty.
export function lowPoint(series, days, fromISO, key = seriesKey(series)) {
  const dates = series?.dates ?? [], bal = series?.[key] ?? [];
  const start = dates.findIndex((d) => d >= fromISO);
  if (start < 0 || days < 1) return null;
  const end = Math.min(start + days, dates.length, bal.length);
  let low = null;
  for (let i = start; i < end; i++) {
    if (low === null || bal[i] < low.value_pence) low = { value_pence: bal[i], date: dates[i] };
  }
  return low;
}

// Usual mid-month dip: median of each month's lowest balance between the 10th and 20th.
export function usualDip(series, key = seriesKey(series)) {
  const lows = {};
  (series?.dates ?? []).forEach((d, i) => {
    const day = Number(d.slice(8, 10)), m = d.slice(0, 7), v = series[key][i];
    if (day >= 10 && day <= 20) lows[m] = Math.min(lows[m] ?? Infinity, v);
  });
  const sorted = Object.values(lows).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

export function gbp(pence) {
  const abs = Math.abs(pence), pounds = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${pence < 0 ? "-" : ""}£${pounds}.${String(abs % 100).padStart(2, "0")}`;
}

// Alert text when the low point breaks the floor or the usual dip; null when there is no breach.
export function breachMessage(low, { floor = 0, dip = null, label = "cash forecast", link = "" } = {}) {
  if (!low) return null;
  const reasons = [];
  if (low.value_pence < floor) reasons.push(`below the ${gbp(floor)} floor`);
  if (dip !== null && low.value_pence < dip) reasons.push(`deeper than the usual mid-month dip of ${gbp(dip)}`);
  if (!reasons.length) return null;
  const tail = link ? `\nCheck it in the app: ${link}` : "";
  return `Cash alert: Larkhall's ${label} drops to ${gbp(low.value_pence)} on ${low.date}, ${reasons.join(" and ")}.${tail}`;
}
