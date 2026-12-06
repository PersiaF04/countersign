"use client";

// Cash forecast by scenario: the weekly low of each engine series (the risk that matters), drawn as
// monotone lines. The selected what-if is a soft area either side of £0; comparisons are thin lines.
import { useEffect, useId, useRef, useState } from "react";
import { area, curveMonotoneX, line } from "d3-shape";

import { roundTicks, weeklyLows, type Pt } from "../lib/cashSeries";
import type { Deal } from "../lib/deal";
import { useInView, usePrefersReduced } from "../lib/motion";

type Line = { key: string; label: string; pts: Pt[] };

const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + Math.round(Math.abs(p) / 100).toLocaleString("en-GB");
const gbpK = (p: number) => (p < 0 ? "-" : "") + "£" + Math.abs(p / 100_000) + (p ? "k" : "");
const dayMonth = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const MS = 240;

/** Morphs between point sets over MS with ease-out (the CountUp curve); jumps under reduced motion. */
function useMorph(target: Line[], reduced: boolean): Line[] {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const key = target.map((l) => l.key + l.label).join();
  useEffect(() => {
    const a = from.current;
    if (reduced || a.length !== target.length) return setShown((from.current = target));
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = 1 - (1 - Math.min(1, (t - t0) / MS)) ** 3;
      const mix = (x: number, y: number) => x + (y - x) * k;
      from.current = target.map((l, n) => ({ ...l, pts: l.pts.map((p, j) => ({ i: mix(a[n].pts[j]?.i ?? p.i, p.i), v: mix(a[n].pts[j]?.v ?? p.v, p.v) })) }));
      setShown(from.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduced]);
  return shown;
}

export default function CashChart({ deal, days, roast, dip }: { deal: Deal; days: number; roast: number; dip?: number }) {
  const { dates, without_deal } = deal.series;
  const scen = deal.scenarios ?? [];
  const find = (d: number) => scen.find((s) => s.payment_days === d && Math.abs(s.roast_loss - roast) < 1e-9 && s.series);
  const sel = find(days);
  const other = find(days === 30 ? 60 : 30);
  const pct = `${Math.round(roast * 100)}%`;
  const target: Line[] = [
    { key: "base", label: "Current books", pts: weeklyLows(dates, without_deal) },
    ...(other ? [{ key: "cmp", label: `${other.payment_days} days`, pts: weeklyLows(dates, other.series!) }] : []),
    { key: "sel", label: `${days} days · ${pct}`, pts: weeklyLows(dates, sel?.series ?? deal.series.with_deal) },
  ];
  const low = sel ? { pence: sel.low_pence, date: sel.low_date } : deal.series.low_point;

  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(880);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || 880));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const reduced = usePrefersReduced();
  const seen = useInView(box);
  const lines = useMorph(target, reduced);

  const phone = W < 640;
  const fs = phone ? 12 : 13;
  const H = phone ? Math.round(W * 1.25) : Math.max(300, Math.round(W * 0.4));
  const L = 44, R = phone ? 8 : 104, T = 12, B = 28;
  const all = [0, dip ?? 0, ...without_deal, ...scen.flatMap((s) => weeklyLows(dates, s.series ?? []).map((p) => p.v))];
  const hi = Math.max(...all), lo = Math.min(...all) - (hi - Math.min(...all)) * 0.08;
  const x = (i: number) => L + (i / (dates.length - 1)) * (W - L - R);
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const path = line<Pt>((p) => x(p.i), (p) => y(p.v)).curve(curveMonotoneX);
  const fill = area<Pt>((p) => x(p.i), y(0), (p) => y(p.v)).curve(curveMonotoneX);
  const months = dates.flatMap((d, i) => (d.slice(8) === "01" ? [[d, i] as const] : [])).filter((_, n) => !phone || n % 2 === 0);
  const shownSel = lines[lines.length - 1].pts;
  const lp = shownSel.reduce((a, b) => (b.v < a.v ? b : a));
  const ends = lines.map((l) => ({ ...l, ey: y(l.pts[l.pts.length - 1].v) })).sort((a, b) => a.ey - b.ey);
  ends.forEach((e, n) => { e.ey = Math.max(e.ey, n ? ends[n - 1].ey + fs + 4 : phone ? fs + 8 : fs); });
  const id = useId();
  const halo = { stroke: "var(--color-ground)", strokeWidth: 4, paintOrder: "stroke" } as const;
  const tone = (k: string) => (k === "base" ? "var(--color-muted)" : "var(--color-green)");

  const lowY = y(lp.v) + fs + 10;
  const dipY = dip === undefined ? 0 : Math.abs(lowY - (y(dip) + fs + 3)) < fs + 4 ? y(dip) - 5 : y(dip) + fs + 3;
  // The box takes H's formula in CSS (container widths) so its height is right before the width is measured: no shift on load (#556).
  return (
    <div className="@container">
    <div ref={box} className="h-[max(300px,40cqw)] @max-[640px]:h-[125cqw]">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block h-auto max-w-full" role="img"
        aria-label={`Weekly low cash balance: ${days} days at ${pct} roast loss${other ? `, ${other.payment_days} days` : ""} and current books. Lowest ${gbp(low.pence)} on ${dayMonth(low.date)}.`}>
        <clipPath id={`${id}a`}><rect x={0} y={0} width={W} height={y(0)} /></clipPath>
        <clipPath id={`${id}b`}><rect x={0} y={y(0)} width={W} height={H} /></clipPath>
        {roundTicks(lo, hi).map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "rgba(242,245,247,0.55)" : "var(--color-line)"} strokeWidth={t === 0 ? 1.5 : 1} />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" className="num" fontSize={fs} fill="var(--color-muted)">{gbpK(t)}</text>
          </g>
        ))}
        {dip ? (
          <g opacity="0.7">
            <line x1={L} x2={W - R} y1={y(dip)} y2={y(dip)} stroke="var(--color-muted)" strokeDasharray="2 5" />
            <text x={L + 4} y={dipY} fontSize={fs} fill="var(--color-muted)" {...halo}>Usual dip{phone ? "" : ` ${gbp(dip)}`}</text>
          </g>
        ) : null}
        {months.map(([d, i]) => (
          <text key={d} x={x(i)} y={H - 8} fontSize={fs} fill="var(--color-muted)" textAnchor={i ? "middle" : "start"}>
            {new Date(d).toLocaleDateString("en-GB", { month: "short" })}
          </text>
        ))}
        <path d={fill(shownSel) ?? ""} fill="var(--color-green)" opacity="0.14" clipPath={`url(#${id}a)`} />
        <path d={fill(shownSel) ?? ""} fill="var(--color-alert)" opacity="0.22" clipPath={`url(#${id}b)`} />
        {lines.map((l) => (
          <path key={l.key} d={path(l.pts) ?? ""} fill="none" stroke={tone(l.key)}
            strokeWidth={l.key === "sel" ? 2.5 : 1.25} strokeDasharray={l.key === "base" ? "4 4" : undefined} opacity={l.key === "cmp" ? 0.6 : 1}
            pathLength={l.key === "sel" ? 1 : undefined} className={l.key === "sel" && seen ? "draw-in" : undefined} style={{ animationDuration: "var(--dur-move)" }} />
        ))}
        {ends.map((e) => (
          <text key={e.key} x={phone ? W - R : W - R + 8} y={phone ? e.ey - 6 : e.ey + 4} textAnchor={phone ? "end" : "start"} fontSize={fs}
            fontWeight={e.key === "sel" ? 600 : 400} fill={e.key === "sel" ? "var(--color-ink)" : tone(e.key)} {...halo}>{e.label}</text>
        ))}
        <circle cx={x(lp.i)} cy={y(lp.v)} r="5" fill="var(--color-alert)" stroke="var(--color-ground)" strokeWidth="2" />
        <text x={x(lp.i)} y={lowY} textAnchor={x(lp.i) > W * 0.6 ? "end" : "middle"} fontSize={fs + 1} fontWeight="600"
          fill={low.pence < 0 ? "var(--color-alert)" : "var(--color-ink)"} className="num" {...halo}>
          Low {gbp(low.pence)} · {dayMonth(low.date)}
        </text>
      </svg>
    </div>
    </div>
  );
}
