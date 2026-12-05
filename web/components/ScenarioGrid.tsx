"use client";
// The engine's precomputed scenario grid (deal.json `scenarios`): lowest balance per payment-days ×
// roast-loss cell. Read-only display of shipped numbers; nothing is recomputed here.
import { useState } from "react";

import type { Scenario } from "../lib/deal";
import { day, gbp } from "../lib/scenario";

type Key = { payment_days: number; roast_loss: number };
const same = (s: Key, k: Key | null) => !!k && s.payment_days === k.payment_days && Math.abs(s.roast_loss - k.roast_loss) < 1e-9;
const pounds = (p: number) => (p < 0 ? "-" : "") + "£" + Math.round(Math.abs(p) / 100).toLocaleString("en-GB");
const pct = (r: number) => `${Math.round(r * 100)}%`;

export default function ScenarioGrid({ scenarios, current, onPick }: { scenarios: Scenario[]; current?: Key; onPick?: (k: Key) => void }) {
  const [open, setOpen] = useState<Key | null>(null);
  if (!scenarios.length) return null;
  const daysCols = [...new Set(scenarios.map((s) => s.payment_days))].sort((a, b) => a - b);
  const lossRows = [...new Set(scenarios.map((s) => s.roast_loss))].sort((a, b) => a - b);
  const peak = Math.max(...scenarios.map((s) => Math.abs(s.low_pence))) || 1;
  const shade = (p: number) => `rgba(${p < 0 ? "255, 142, 128" : "79, 209, 165"}, ${(0.1 + 0.4 * Math.abs(p) / peak).toFixed(2)})`;
  // When synced, the readout closes once the what-if moves off the opened cell.
  const shown = open && (!onPick || same(open, current ?? null)) ? open : null;
  const sel = scenarios.find((s) => same(s, shown));

  return (
    <div className="mt-4" data-testid="scenario-grid">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 font-mono text-[10px] uppercase text-[#777]">
        <span>Lowest balance by scenario · precomputed by the engine</span>
        {onPick && <span className="normal-case">Highlight follows the D1 what-if</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[280px] border-separate border-spacing-0.5 text-[12px]">
          <thead>
            <tr>
              <th scope="col" className="px-2 py-1 text-left font-mono text-[10px] font-normal text-[#888]">Roast loss</th>
              {daysCols.map((d) => <th key={d} scope="col" className="num px-2 py-1 text-right font-normal text-[#888]">{d} days</th>)}
            </tr>
          </thead>
          <tbody>
            {lossRows.map((r) => (
              <tr key={r}>
                <th scope="row" className="num px-2 py-1 text-left font-normal text-[#aaa]">{pct(r)}</th>
                {daysCols.map((d) => {
                  const s = scenarios.find((x) => same(x, { payment_days: d, roast_loss: r }));
                  if (!s) return <td key={d} className="px-2 py-1 text-right text-muted">–</td>;
                  const cur = same(s, current ?? null);
                  return (
                    <td key={d} className="p-0">
                      <button
                        onClick={() => { setOpen(same(s, shown) ? null : s); onPick?.(s); }}
                        aria-pressed={same(s, shown)}
                        aria-current={cur ? "true" : undefined}
                        aria-label={`${d} days, ${pct(r)} roast loss: lowest ${pounds(s.low_pence)}`}
                        style={{ background: shade(s.low_pence) }}
                        className={`num block w-full rounded-[3px] px-2 py-1.5 text-right text-ink max-md:min-h-11 ${cur ? "outline-2 -outline-offset-2 outline-white font-semibold" : "hover:outline hover:outline-white/40"}`}
                      >
                        {pounds(s.low_pence)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel && (
        <p className="num mt-2 text-[12px] text-[#ddd] max-md:text-sm" role="status">
          At {sel.payment_days} days and {pct(sel.roast_loss)} roast loss the low is{" "}
          <span className={`font-semibold ${sel.low_pence < 0 ? "text-alert" : "text-green"}`}>{gbp(sel.low_pence)}</span> on {day(sel.low_date)}.
        </p>
      )}
    </div>
  );
}
