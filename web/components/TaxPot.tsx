// Per-payment tax set-aside schedule from engine/catches/tax_pot.py (issue #217).
// Money is always static (no count-ups); every row expands to its working and sources.
import { gbp } from "../lib/scenario";
import { sourceUrl } from "../lib/sourceLink";

export interface TaxPotSource {
  file?: string;
  pack?: string;
  file_id?: string;
  row?: number | string;
  page?: number;
  line?: number;
  cell?: string;
  excerpt?: string;
}

export interface TaxPotRow {
  date: string;
  pence: number;
  payer?: string | null;
  payee?: string | null;
  set_aside_pence: number;
  rate: number;
  pot_pence: number;
  working: string;
  sources: TaxPotSource[];
}

export interface TaxPotData {
  client: string;
  check: "tax_pot";
  rows: TaxPotRow[];
  pot_pence: number;
  not_income?: { date: string; pence: number; payee: string; source: TaxPotSource }[];
}

const fmtDate = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const srcLabel = (s: TaxPotSource) => {
  const name = s.file ? s.file.split("/").pop() : s.file_id ?? "Source";
  const loc = s.cell ? ` ${s.cell}` : s.line ? `:${s.line}` : s.page ? ` p.${s.page}` : s.row ? ` ${s.row}` : "";
  return `${name}${loc}`;
};

export default function TaxPot({ pot }: { pot: TaxPotData }) {
  if (!pot.rows.length) return null;
  return (
    <section aria-labelledby="tax-pot-heading" className="min-w-0 rounded-card border border-line bg-paper px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="tax-pot-heading" className="text-body-lg font-semibold text-ink">Tax pot</h2>
        <span className="num text-title text-green">{gbp(pot.pot_pence)}</span>
      </div>
      <p className="mt-1 text-caption text-muted">
        {pot.rows.length} {pot.rows.length === 1 ? "payment" : "payments"} in · select a row for working and sources
      </p>
      <ul className="mt-3 flex flex-col divide-y divide-line border-t border-line">
        {pot.rows.map((r, i) => {
          const who = r.payer || r.payee;
          const pct = r.rate > 0 ? ` (${(r.rate * 100).toFixed(1)}%)` : "";
          const first = r.sources[0];
          return (
            <li key={`${r.date}-${r.pence}-${i}`} className="min-w-0">
              <details className="group">
                <summary className="flex min-h-[44px] cursor-pointer list-none flex-col justify-center gap-1 py-2.5 text-body hover:text-ink">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-ink">
                      <span className="num">{fmtDate(r.date)}</span>
                      {who && <span className="text-muted"> · {who}</span>}
                    </span>
                    <span className="num shrink-0 font-medium text-ink">+{gbp(r.pence)}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 text-caption">
                    <span className={r.set_aside_pence > 0 ? "num text-ink" : "num text-muted"}>
                      Put aside {gbp(r.set_aside_pence)}{pct}
                    </span>
                    <span className={r.pot_pence > 0 ? "num shrink-0 text-green" : "num shrink-0 text-muted"}>
                      Pot {gbp(r.pot_pence)}
                    </span>
                  </div>
                </summary>
                <div className="mb-3 flex flex-col gap-2 rounded-card border border-line bg-ground p-3 text-caption">
                  <p className="leading-relaxed break-words text-ink">{r.working}</p>
                  {first?.excerpt && (
                    <p className="font-mono break-words text-muted">{first.excerpt}</p>
                  )}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-2 text-muted">
                    {r.sources.map((s, j) => {
                      const href = sourceUrl(s);
                      const label = srcLabel(s);
                      return href ? (
                        <a key={j} href={href} target="_blank" rel="noreferrer" className="break-all underline decoration-line underline-offset-4 hover:text-ink">
                          {label}
                        </a>
                      ) : (
                        <span key={j} className="font-mono break-all text-muted">{label}</span>
                      );
                    })}
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {pot.not_income && pot.not_income.length > 0 && (
        <p className="mt-3 border-t border-line pt-2 text-caption text-muted">
          Not counted as income: {pot.not_income.map((n) => `${n.payee} ${gbp(n.pence)} (${fmtDate(n.date)})`).join(" · ")}.
        </p>
      )}
    </section>
  );
}
