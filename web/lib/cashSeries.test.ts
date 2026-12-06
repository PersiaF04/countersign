import { expect, test } from "vitest";

import deal from "../public/data/deal.json";
import type { Deal } from "./deal";
import { roundTicks, weeklyLows } from "./cashSeries";

const d = deal as unknown as Deal;
const lowest = (s: number[]) => weeklyLows(d.series.dates, s).reduce((a, b) => (b.v < a.v ? b : a));

test("the lowest weekly low is the engine's low point, for every series it ships", () => {
  const p = lowest(d.series.with_deal);
  expect([p.v, d.series.dates[p.i]]).toEqual([d.series.low_point.pence, d.series.low_point.date]);
  expect(d.scenarios?.length).toBeGreaterThan(0);
  for (const s of d.scenarios ?? []) {
    const q = lowest(s.series!);
    expect([q.v, d.series.dates[q.i]]).toEqual([s.low_pence, s.low_date]);
  }
});

test("weekly lows are one point per Monday-to-Sunday week, in date order", () => {
  const w = weeklyLows(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-14"], [5, 3, 4, 9]);
  expect(w).toEqual([{ i: 0, v: 5 }, { i: 1, v: 3 }, { i: 3, v: 9 }]);
  expect(weeklyLows(d.series.dates, d.series.with_deal)).toHaveLength(31);
});

test("y ticks are round £ steps covering the data range, so no line runs past a tick", () => {
  expect(roundTicks(-2_700_000, 5_900_000)).toEqual([-4_000_000, -2_000_000, 0, 2_000_000, 4_000_000, 6_000_000]);
  expect(roundTicks(-900_000, 1_200_000)).toEqual([-1_000_000, -500_000, 0, 500_000, 1_000_000, 1_500_000]);
  const vs = [0, ...d.series.without_deal, ...d.series.with_deal, ...(d.scenarios ?? []).flatMap((s) => s.series!)];
  const ticks = roundTicks(Math.min(...vs), Math.max(...vs));
  expect(ticks[0]).toBeLessThanOrEqual(Math.min(...vs));
  expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(Math.max(...vs));
});
