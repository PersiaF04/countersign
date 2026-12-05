"use client";

import { useEffect, useState } from "react";

type Source = { file: string; row?: number; page?: number; line?: number; message_id?: string; cell?: string; excerpt?: string };
type Figure = { id: string; label: string; pence: number; display: string; sources: Source[]; how: string };
type Rule = { name: string; url: string };
type Deal = {
  fixture?: boolean;
  trigger: { chat_line: string; from?: string; at?: string; source?: Source; email: { file: string; subject?: string } };
  offer: { kg_per_month: number; start: string; payment_days: number; months: number; price_fixed: boolean; reply_by: string };
  alerts: { id: string; severity: string; title: string; detail: string; amount?: Figure; action: string; rule?: Rule; sources: Source[] }[];
  verdict: { answer: string; conditions: string[]; figures: Figure[] };
  series: { dates: string[]; without_deal: number[]; with_deal: number[]; low_point: { date: string; pence: number; series: string } };
  figures: Figure[];
  assumptions: { id: string; label: string; value: number | null; editable: boolean; known: boolean; note: string }[];
  cant_tell: string[];
  question_for_maya: { text: string; why: string };
  flags: { id: string; title: string; detail: string; rule?: Rule; sources: Source[] }[];
};
type Decided = { item: string; action: string; at: string; saved: string };
type Drawer = { title: string; sources: Source[]; how?: string; display?: string };

const REPO = "https://github.com/PersiaF04/larkhall-deal-check/blob/main/data/pack/";
const srcUrl = (s: Source) => REPO + s.file + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
const where = (s: Source) =>
  [s.row && `row ${s.row}`, s.page && `page ${s.page}`, s.line && `line ${s.line}`, s.message_id && `message ${s.message_id}`, s.cell && `cell ${s.cell}`]
    .filter(Boolean)
    .join(", ");
const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + Math.round(Math.abs(p) / 100).toLocaleString("en-GB");
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-paper p-6">
      <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Chip({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  return (
    <button
      onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="rounded-md border border-line bg-ground px-3 py-2 text-left transition hover:border-green"
    >
      <div className="text-xs text-muted">{f.label}</div>
      <div className={`num text-lg font-semibold ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</div>
    </button>
  );
}

function CashChart({ s }: { s: Deal["series"] }) {
  const W = 880, H = 280, L = 70, R = 20, T = 16, B = 34;
  const all = [...s.with_deal, ...s.without_deal, 0];
  const min = Math.min(...all), max = Math.max(...all);
  const x = (i: number) => L + (i / (s.dates.length - 1)) * (W - L - R);
  const y = (v: number) => T + ((max - v) / (max - min)) * (H - T - B);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const li = s.dates.indexOf(s.low_point.date);
  const ticks = [min, (min + max) / 2, max];
  const months = s.dates.map((d, i) => [d, i] as const).filter(([d], i) => i === 0 || d.slice(5, 7) !== s.dates[i - 1].slice(5, 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cash balance with and without the deal">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e3ddd0" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="num" fontSize="11" fill="#5f6b63">{gbp(t)}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#1f2a24" strokeWidth="1" />
      {months.map(([d, i]) => (
        <text key={d} x={x(i)} y={H - 10} fontSize="11" fill="#5f6b63">
          {new Date(d).toLocaleDateString("en-GB", { month: "short" })}
        </text>
      ))}
      <path d={path(s.without_deal)} fill="none" stroke="#9aa69e" strokeWidth="2" strokeDasharray="5 4" />
      <path d={path(s.with_deal)} fill="none" stroke="#1d5b43" strokeWidth="2.5" />
      {li >= 0 && (
        <g>
          <circle cx={x(li)} cy={y(s.low_point.pence)} r="5" fill="#fffdf8" stroke="#1d5b43" strokeWidth="2.5" />
          <text x={x(li) + 10} y={y(s.low_point.pence) + 4} fontSize="12" fontWeight="600" fill="#1f2a24" className="num">
            Low {gbp(s.low_point.pence)} on {fmtDate(s.low_point.date)}
          </text>
        </g>
      )}
    </svg>
  );
}

export default function ReviewScreen() {
  const [deal, setDeal] = useState<Deal | null>(null);
  const [err, setErr] = useState("");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [roast, setRoast] = useState<number | null>(null);
  const [decided, setDecided] = useState<Decided[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/data/deal.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDeal)
      .catch((e) => setErr(`Could not load deal.json (${e})`));
  }, []);

  async function decide(action: string, item = "deal") {
    setBusy(true);
    let saved = "Not saved: request failed";
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item, action, by: "Fiona", at: new Date().toISOString() }),
      });
      const j = await r.json();
      saved = j.persisted ? `Saved via ${j.via}` : j.error ? `Not saved: ${j.error}` : "Not saved: no store configured";
    } catch {}
    setDecided((d) => [{ item, action, at: new Date().toLocaleTimeString("en-GB"), saved }, ...d]);
    setBusy(false);
  }

  if (err) return <main className="p-10 text-alert">{err}</main>;
  if (!deal) return <main className="p-10 text-muted">Loading deal check…</main>;

  const roastA = deal.assumptions.find((a) => a.id === "roast_loss");
  const open = (d: Drawer) => setDrawer(d);

  return (
    <div className="min-h-screen">
      {deal.fixture && (
        <div className="bg-ink px-6 py-2 text-center text-sm text-paper">Sample data: engine output pending</div>
      )}
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-8 py-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted">Deal check</div>
            <h1 className="text-xl font-semibold">Larkhall Coffee Roasters</h1>
          </div>
          <div className="text-right text-sm text-muted">
            Reviewer <span className="font-medium text-ink">Fiona</span>
            <br />
            Reply to Steamline by <span className="num font-medium text-ink">{fmtDate(deal.offer.reply_by)}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-[1fr_300px] gap-6 px-8 py-8">
        <div className="space-y-6">
          <div className="max-w-md rounded-2xl rounded-tl-sm bg-green-soft p-4 shadow-sm">
            <div className="mb-1 text-xs font-semibold text-green">{deal.trigger.from ?? "Maya"} · WhatsApp</div>
            <p className="text-base">{deal.trigger.chat_line}</p>
            <a href={REPO + deal.trigger.email.file} target="_blank" rel="noreferrer"
              className="mt-3 flex items-center gap-3 rounded-lg border border-line bg-paper px-3 py-2 text-sm hover:border-green">
              <span className="rounded bg-green px-1.5 py-0.5 text-[10px] font-bold text-paper">EML</span>
              <span className="truncate">{deal.trigger.email.subject ?? deal.trigger.email.file.split("/").pop()}</span>
            </a>
            <div className="num mt-1 text-right text-xs text-muted">{deal.trigger.at ? new Date(deal.trigger.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : ""}</div>
          </div>

          {deal.alerts.map((a) => (
            <section key={a.id} className="rounded-lg border-2 border-alert bg-alert-soft p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-alert">Stop: payment held</div>
                  <h2 className="mt-1 text-lg font-semibold">{a.title}</h2>
                  <p className="mt-2 max-w-2xl text-sm">{a.detail}</p>
                  <p className="mt-3 text-sm font-semibold text-alert">{a.action}</p>
                </div>
                {a.amount && <Chip f={a.amount} open={open} />}
              </div>
              <div className="mt-4 flex flex-wrap gap-4 text-sm">
                <button className="underline" onClick={() => open({ title: a.title, sources: a.sources })}>Sources ({a.sources.length})</button>
                {a.rule && <a className="underline" href={a.rule.url} target="_blank" rel="noreferrer">{a.rule.name}</a>}
                <button disabled={busy} onClick={() => decide("hold", `alert:${a.id}`)} className="ml-auto rounded-md bg-alert px-3 py-1 font-medium text-paper">Keep payment held</button>
              </div>
            </section>
          ))}

          <Section title="Verdict">
            <p className="text-2xl font-semibold text-green">
              {deal.verdict.answer === "yes_only_if" ? "Yes, only if…" : deal.verdict.answer}
            </p>
            <ol className="mt-3 list-decimal space-y-1 pl-6">
              {deal.verdict.conditions.map((c) => <li key={c}>{c}</li>)}
            </ol>
            <p className="num mt-4 text-sm text-muted">
              Offer: {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month from {fmtDate(deal.offer.start)}, paid at {deal.offer.payment_days} days, {deal.offer.months} months, price {deal.offer.price_fixed ? "fixed" : "variable"}.
            </p>
          </Section>

          <Section title="Cash with and without the deal">
            <div className="mb-2 flex gap-6 text-xs text-muted">
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-green" />With the deal</span>
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dashed border-[#9aa69e]" />Without</span>
            </div>
            <CashChart s={deal.series} />
          </Section>

          <Section title="Key figures">
            <div className="grid grid-cols-3 gap-3">
              {deal.figures.map((f) => <Chip key={f.id} f={f} open={open} />)}
            </div>
          </Section>

          <Section title="Flags">
            <ul className="divide-y divide-line">
              {deal.flags.map((f) => (
                <li key={f.id} className="py-3">
                  <div className="font-medium">{f.title}</div>
                  <div className="text-sm text-muted">{f.detail}</div>
                  <div className="mt-1 flex gap-4 text-sm">
                    {f.rule && <a className="text-green underline" href={f.rule.url} target="_blank" rel="noreferrer">{f.rule.name}</a>}
                    <button className="underline" onClick={() => open({ title: f.title, sources: f.sources })}>Sources</button>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Assumptions">
            <ul className="space-y-3">
              {deal.assumptions.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">{a.label}</div>
                    <div className="text-sm text-muted">{a.note}{a.known ? "" : " · labelled, not known"}</div>
                  </div>
                  <div className="num text-right">{a.value == null ? "Unknown" : `${Math.round(a.value * 100)}%`}</div>
                </li>
              ))}
            </ul>
            {roastA?.editable && roastA.value != null && (
              <div className="mt-5 rounded-md bg-ground p-4">
                <label className="flex items-center gap-4 text-sm">
                  Try roast loss
                  <input type="range" min={10} max={22} value={roast ?? Math.round(roastA.value * 100)}
                    onChange={(e) => setRoast(Number(e.target.value))} className="flex-1 accent-green" />
                  <span className="num w-10 font-semibold">{roast ?? Math.round(roastA.value * 100)}%</span>
                </label>
                {roast != null && roast !== Math.round(roastA.value * 100) && (
                  <p className="mt-2 text-sm font-medium text-ink">Recompute needed: figures above still use {Math.round(roastA.value * 100)}%.</p>
                )}
              </div>
            )}
          </Section>

          <div className="grid grid-cols-2 gap-6">
            <Section title="What I can't tell">
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {deal.cant_tell.map((c) => <li key={c}>{c}</li>)}
              </ul>
            </Section>
            <Section title="One question for Maya">
              <p className="font-medium">{deal.question_for_maya.text}</p>
              <p className="mt-2 text-sm text-muted">{deal.question_for_maya.why}</p>
            </Section>
          </div>
        </div>

        <aside className="space-y-6">
          <div className="sticky top-6 space-y-6">
            <Section title="Decision">
              <div className="grid gap-2">
                <button disabled={busy} onClick={() => decide("approve")} className="rounded-md bg-green px-4 py-2 font-medium text-paper hover:opacity-90">Approve</button>
                <button disabled={busy} onClick={() => decide("edit")} className="rounded-md border border-green px-4 py-2 font-medium text-green hover:bg-green-soft">Edit</button>
                <button disabled={busy} onClick={() => decide("hold")} className="rounded-md border border-line px-4 py-2 font-medium hover:bg-ground">Hold</button>
              </div>
            </Section>
            <Section title="Just decided">
              {decided.length === 0 ? (
                <p className="text-sm text-muted">Nothing yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {decided.map((d, i) => (
                    <li key={i} className="border-b border-line pb-2">
                      <span className="font-medium capitalize">{d.action}</span> {d.item} <span className="num text-muted">{d.at}</span>
                      <div className={d.saved.startsWith("Saved") ? "text-green" : "text-muted"}>{d.saved}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </aside>
      </main>

      {drawer && (
        <div className="fixed inset-0 z-10 flex justify-end bg-ink/20" onClick={() => setDrawer(null)}>
          <div className="h-full w-[440px] overflow-y-auto border-l border-line bg-paper p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted">Source</div>
                <h3 className="text-lg font-semibold">{drawer.title}</h3>
                {drawer.display && <div className="num text-2xl font-semibold">{drawer.display}</div>}
              </div>
              <button onClick={() => setDrawer(null)} className="text-sm underline">Close</button>
            </div>
            {drawer.how && <p className="mt-4 rounded-md bg-ground p-3 text-sm"><span className="font-medium">How: </span>{drawer.how}</p>}
            <ul className="mt-4 space-y-4">
              {drawer.sources.map((s, i) => (
                <li key={i} className="text-sm">
                  <a href={srcUrl(s)} target="_blank" rel="noreferrer" className="break-all font-medium text-green underline">{s.file}</a>
                  <div className="text-muted">{where(s)}</div>
                  {s.excerpt && <pre className="mt-1 whitespace-pre-wrap rounded bg-ground p-2 font-mono text-xs">{s.excerpt}</pre>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
