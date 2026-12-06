// The cash chart's view of an engine series: its weekly lows, and round £ steps for the y axis.
export type Pt = { i: number; v: number };

/** The lowest balance in each Monday-to-Sunday week, at the day it happens. */
export function weeklyLows(dates: string[], series: number[]): Pt[] {
  const out = new Map<number, Pt>();
  dates.forEach((d, i) => {
    const t = Date.parse(d);
    const week = t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5;
    const cur = out.get(week);
    if (!cur || series[i] < cur.v) out.set(week, { i, v: series[i] });
  });
  return [...out.values()];
}

export function roundTicks(lo: number, hi: number): number[] {
  const step = [5e5, 1e6, 2e6, 2.5e6, 5e6, 1e7].find((s) => (hi - lo) / s <= 5) ?? 1e7;
  const out = [];
  for (let t = Math.floor(lo / step) * step; t <= Math.ceil(hi / step) * step; t += step) out.push(t);
  return out;
}
