// Cash forecast by scenario: the engine's daily balance series, drawn as lines.
import type { Deal } from "../lib/deal";

const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + Math.round(Math.abs(p) / 100).toLocaleString("en-GB");
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function CashChart({ s, dip }: { s: Deal["series"]; dip?: number }) {
  const W = 880, H = 340, L = 78, R = 20, T = 16, B = 46;
  const all = [...s.with_deal, ...s.without_deal, ...(s.with_deal_30 ?? []), 0, dip ?? 0];
  const min = Math.min(...all), max = Math.max(...all);
  const x = (i: number) => L + (i / (s.dates.length - 1)) * (W - L - R);
  const y = (v: number) => T + ((max - v) / (max - min)) * (H - T - B);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const li = s.dates.indexOf(s.low_point.date);
  const ticks = [...new Set([min, 0, max])];
  const months = s.dates.map((d, i) => [d, i] as const).filter(([d], i) => i === 0 || d.slice(5, 7) !== s.dates[i - 1].slice(5, 7));
  const halo = { stroke: "var(--color-ground)", strokeWidth: 4, paintOrder: "stroke" } as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Cash balance forecast: current books, with the deal at 60 days and at 30 days">
      {dip ? (
        <rect x={L} width={W - L - R} y={y(dip)} height={y(0) - y(dip)} fill="var(--color-alert)" opacity="0.12" />
      ) : null}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#528a68" : "#262626"} />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="num" fontSize="13" fill="var(--color-muted)">{gbp(t)}</text>
        </g>
      ))}
      {months.map(([d, i]) => (
        <text key={d} x={x(i)} y={H - 8} fontSize="13" fill="var(--color-muted)">
          {new Date(d).toLocaleDateString("en-GB", { month: "short" })}
        </text>
      ))}
      <path d={path(s.without_deal)} fill="none" stroke="#777777" strokeWidth="2" strokeDasharray="5 4" />
      {s.with_deal_30 && <path d={path(s.with_deal_30)} fill="none" stroke="var(--color-green)" strokeWidth="2" strokeDasharray="2 4" />}
      <path d={path(s.with_deal)} pathLength={1} className="draw-line" fill="none" stroke="var(--color-green)" strokeWidth="2.5" />
      {li >= 0 && (
        <g>
          <circle cx={x(li)} cy={y(s.low_point.pence)} r="6" fill="var(--color-alert)" stroke="var(--color-ground)" strokeWidth="2" />
          <text x={x(li) + 12} y={y(s.low_point.pence) + 20} fontSize="14" fontWeight="500" fill="var(--color-alert)" className="num" {...halo}>
            Low {gbp(s.low_point.pence)} on {fmtDate(s.low_point.date)}
          </text>
        </g>
      )}
    </svg>
  );
}
