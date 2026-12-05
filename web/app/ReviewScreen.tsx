"use client";

import { useEffect, useState } from "react";

import type { Deal, Figure, Source } from "../lib/deal";
import VoiceAsk from "../components/VoiceAsk";
import ReceiptsTab from "../components/ReceiptsTab";
import AgentRun from "../components/AgentRun";
import type { Unmatched } from "../lib/figureCheck";

type Draft = { status: string; draft?: string; unmatched?: Unmatched[]; replayed?: boolean; error?: string };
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
// Engine prose: show ISO dates as "9 Feb 2027" and keep money and dates from breaking across lines.
const Prose = ({ t }: { t: string }) => (
  <>
    {t.split(/(-?£[\d,]+(?:\.\d+)?|\d{4}-\d{2}-\d{2})/).map((p, i) =>
      i % 2 ? <span key={i} className="num whitespace-nowrap">{/^\d{4}-/.test(p) ? fmtDate(p) : p}</span> : p,
    )}
  </>
);

// Working-paper schedule: a reference code in the left gutter, a hairline rule above the title.
function Section({ title, code, children }: { title: string; code?: string; children: React.ReactNode }) {
  return (
    <section id={code && `sec-${code}`} className="grid grid-cols-[3rem_minmax(0,1fr)] border-t border-ink/80 bg-paper px-4 pb-6 pt-4 sm:px-6">
      <div className="num pt-0.5 text-sm font-semibold text-muted">{code}</div>
      <div className="min-w-0">
        <h2 className="mb-4 text-base font-semibold text-ink">{title}</h2>
        {children}
      </div>
    </section>
  );
}

// A figure is a ledger line: label left, amount right in the mono column; the line opens its evidence.
function Chip({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  return (
    <button
      onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="group flex w-full items-baseline justify-between gap-4 border-b border-line py-2.5 text-left transition-colors duration-150 hover:bg-green-soft"
    >
      <span className="min-w-0 break-words text-sm text-muted group-hover:text-ink"><Prose t={f.label} /></span>
      <span className={`num shrink-0 text-lg font-semibold ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</span>
    </button>
  );
}

function CashChart({ s, dip }: { s: Deal["series"]; dip?: number }) {
  const W = 880, H = 340, L = 78, R = 20, T = 16, B = 46;
  const all = [...s.with_deal, ...s.without_deal, ...(s.with_deal_30 ?? []), 0, dip ?? 0];
  const min = Math.min(...all), max = Math.max(...all);
  const x = (i: number) => L + (i / (s.dates.length - 1)) * (W - L - R);
  const y = (v: number) => T + ((max - v) / (max - min)) * (H - T - B);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const li = s.dates.indexOf(s.low_point.date);
  const ticks = [...new Set([min, 0, max])];
  const months = s.dates.map((d, i) => [d, i] as const).filter(([d], i) => i === 0 || d.slice(5, 7) !== s.dates[i - 1].slice(5, 7));
  const halo = { stroke: "var(--color-paper)", strokeWidth: 4, paintOrder: "stroke" } as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Cash balance with and without the deal">
      {dip ? (
        <rect x={L} width={W - L - R} y={y(dip)} height={y(0) - y(dip)} fill="#b42318" opacity="0.1" />
      ) : null}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--color-ink)" : "var(--color-line)"} />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="num" fontSize="13" fill="var(--color-muted)">{gbp(t)}</text>
        </g>
      ))}
      {months.map(([d, i]) => (
        <text key={d} x={x(i)} y={H - 8} fontSize="13" fill="var(--color-muted)">
          {new Date(d).toLocaleDateString("en-GB", { month: "short" })}
        </text>
      ))}
      <path d={path(s.without_deal)} fill="none" stroke="#8a94a3" strokeWidth="2" strokeDasharray="5 4" />
      {s.with_deal_30 && <path d={path(s.with_deal_30)} fill="none" stroke="var(--color-green)" strokeWidth="2" strokeDasharray="2 4" />}
      <path d={path(s.with_deal)} fill="none" stroke="var(--color-green)" strokeWidth="2.5" />
      {li >= 0 && (
        <g>
          <circle cx={x(li)} cy={y(s.low_point.pence)} r="6" fill="#b42318" stroke="var(--color-paper)" strokeWidth="2" />
          <text x={x(li) + 12} y={y(s.low_point.pence) + 20} fontSize="14" fontWeight="600" fill="#b42318" className="num" {...halo}>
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
  const [days, setDays] = useState(60);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [tab, setTab] = useState<"deal" | "receipts">("deal");

  // Workspace sidebar links: "#receipts" opens the Receipts tab, "#sec-XX" returns to the deal check.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (h === "#receipts") setTab("receipts");
      else if (h.startsWith("#sec-")) {
        setTab("deal");
        setTimeout(() => document.getElementById(h.slice(1))?.scrollIntoView({ behavior: "smooth" }), 0);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  async function runDraft(edited?: string) {
    setDraft({ status: "working" });
    try {
      const r = await fetch("/api/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(edited === undefined ? {} : { draft: edited }),
      });
      const j: Draft = await r.json();
      setDraft(j);
      if (j.draft !== undefined) setText(j.draft);
    } catch (e) {
      setDraft({ status: "error", error: String(e) });
    }
  }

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
      saved = j.persisted ? `Saved via ${j.via}` : j.error ? `Not saved: ${j.error}` : "Not saved: no decision store connected, shown here only";
    } catch {}
    setDecided((d) => [{ item, action, at: new Date().toLocaleTimeString("en-GB"), saved }, ...d]);
    setBusy(false);
  }

  if (err) return <main className="p-10 text-alert">{err}</main>;
  if (!deal) return <main className="p-10 text-muted">Loading deal check…</main>;

  const roastA = deal.assumptions?.find((a) => a.id === "roast_loss");
  const open = (d: Drawer) => setDrawer(d);
  const scen = deal.scenarios ?? [];
  const losses = [...new Set(scen.map((s) => s.roast_loss))].sort();
  const curLoss = roast ?? roastA?.value ?? losses[0];
  const pick = scen.find((s) => s.payment_days === days && Math.abs(s.roast_loss - curLoss) < 1e-9);
  const email = deal.trigger?.email;

  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      {deal.fixture && (
        <div className="bg-ink px-6 py-2 text-center text-sm text-paper">Sample data: engine output pending</div>
      )}
      <header className="border-b border-ink bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 pb-3 pt-6 sm:px-8">
          <div>
            {tab === "deal" ? (
              <>
                <div className="text-sm text-muted">Keane &amp; Keith · deal check working paper · Larkhall Coffee Roasters</div>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">Can Maya take Steamline&apos;s {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month order?</h1>
                <p className="text-sm text-muted">Every figure is checked against the books. Clear the red alert, read the verdict, then approve, edit or hold.</p>
              </>
            ) : (
              <>
                <div className="text-xs uppercase tracking-wider text-muted">Receipts</div>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">Larkhall Coffee Roasters</h1>
              </>
            )}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-sm">
            <dt className="text-muted">Prepared for</dt><dd className="font-medium">Maya, owner</dd>
            <dt className="text-muted">Reviewer</dt><dd className="font-medium">Fiona</dd>
            <dt className="text-muted">Reply to Steamline by</dt><dd className="num font-semibold">{fmtDate(deal.offer.reply_by)}</dd>
          </dl>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-6 px-4 text-sm sm:px-8">
          {(["deal", "receipts"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`border-b-2 py-2 font-medium ${tab === t ? "border-green text-green" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "deal" ? "Deal check" : "Receipts"}
            </button>
          ))}
        </nav>
      </header>

      {tab === "receipts" ? <ReceiptsTab open={open} /> : <main className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_288px]">
        <div className="lg:col-span-2"><AgentRun deal={deal} /></div>
        <div className="flex flex-col gap-8">
          <div id="sec-R1" className="grid grid-cols-[3rem_minmax(0,1fr)] border-t border-ink/80 bg-paper px-4 pb-6 pt-4 sm:px-6">
            <div className="num pt-0.5 text-sm font-semibold text-muted">R1</div>
            <div className="min-w-0">
              <h2 className="mb-4 text-base font-semibold text-ink">What Maya asked</h2>
              <div className="flex flex-wrap items-start gap-4">
                <div className="max-w-md rounded-2xl rounded-tl-sm bg-green-soft px-4 py-3">
                  <div className="mb-1 text-xs font-semibold text-green">Maya · WhatsApp <span className="num font-normal text-muted">{deal.trigger?.when ? new Date(deal.trigger.when).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : ""}</span></div>
                  <p>{deal.trigger?.chat_line}</p>
                </div>
                {email && (
                  <a href={REPO + email.file} target="_blank" rel="noreferrer"
                    className="flex min-w-0 max-w-full items-center gap-3 rounded-md border border-line bg-paper px-3 py-2 text-sm hover:border-green">
                    <span className="rounded bg-green px-1.5 py-0.5 text-[10px] font-bold text-paper">EML</span>
                    <span className="min-w-0 break-all">{email.file.split("/").pop()}</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          {deal.alerts.map((a) => (
            <section key={a.id} id="sec-A0" role="alert" className="-order-1 border-2 border-alert bg-alert-soft">
              <div className="flex items-center justify-between gap-4 bg-alert px-6 py-2 text-paper">
                <span className="text-sm font-bold uppercase tracking-wide">Stop: payment held</span>
                <span className="num text-sm">A0</span>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-6 p-6">
                <div className="min-w-0 flex-1">
                  <h2 className="text-2xl font-semibold leading-snug">{a.title}</h2>
                  <p className="mt-3 max-w-2xl"><Prose t={a.detail} /></p>
                  <p className="mt-3 font-semibold text-alert">{a.action}</p>
                </div>
                {a.amount && <div className="w-full sm:w-64"><Chip f={a.amount} open={open} /></div>}
              </div>
              <div className="flex flex-wrap items-center gap-4 border-t border-alert/30 px-6 py-3 text-sm">
                <button className="font-medium underline" onClick={() => open({ title: a.title, sources: a.sources ?? [] })}>Sources ({a.sources?.length ?? 0})</button>
                {a.rule && <a className="underline" href={a.rule.url} target="_blank" rel="noreferrer">{a.rule.name}</a>}
                <button disabled={busy} onClick={() => decide("hold", `alert:${a.id}`)} className="ml-auto rounded-md bg-alert px-4 py-2 font-semibold text-paper hover:opacity-90">Keep payment held</button>
              </div>
            </section>
          ))}

          <Section title="Verdict" code="B1">
            <p className="text-3xl font-semibold leading-tight tracking-tight text-green">
              {deal.verdict.headline ?? (deal.verdict.answer === "yes_only_if" ? "Yes, only if…" : deal.verdict.answer)}
            </p>
            <ol className="mt-5 border-t border-line">
              {deal.verdict.conditions.map((c, i) => (
                <li key={c} className="grid grid-cols-[2rem_minmax(0,1fr)] border-b border-line py-2.5">
                  <span className="num font-semibold text-green">{i + 1}.</span><span><Prose t={c} /></span>
                </li>
              ))}
            </ol>
            <p className="num mt-4 text-sm text-muted">
              Offer: {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month from {fmtDate(deal.offer.start)}, paid at {deal.offer.payment_days} days, {deal.offer.months} months, price {deal.offer.price_fixed ? "fixed" : "variable"}.
            </p>
          </Section>

          <Section title="Cash with and without the deal" code="B2">
            <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-green" />With the deal (60 days)</span>
              {deal.series.with_deal_30 && <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dotted border-green" />With the deal at 30 days</span>}
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dashed border-[#8a94a3]" />Without</span>
              <span className="flex items-center gap-2"><span className="h-3 w-6 bg-alert/10" /><span>Usual mid-month dip (<span className="num">{deal.figures.find((f) => f.id === "bank.mid_month_dip")?.display}</span>): below its top, overdrawn mid-month</span></span>
            </div>
            <CashChart s={deal.series} dip={deal.figures.find((f) => f.id === "bank.mid_month_dip")?.pence} />
          </Section>

          <Section title="Key figures" code="B3">
            <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {deal.figures.map((f) => <Chip key={f.id} f={f} open={open} />)}
            </div>
          </Section>

          <Section title="Flags" code="C1">
            <ul className="divide-y divide-line">
              {(deal.flags ?? []).map((f) => (
                <li key={f.id} className="py-3">
                  <div className="font-medium">{f.title}</div>
                  <div className="text-sm text-muted">{f.detail}</div>
                  <div className="mt-1 flex gap-4 text-sm">
                    {f.rule && <a className="text-green underline" href={f.rule.url} target="_blank" rel="noreferrer">{f.rule.name}</a>}
                    <button className="underline" onClick={() => open({ title: f.title, sources: f.sources ?? [] })}>Sources</button>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Assumptions" code="D1">
            <ul className="space-y-3">
              {(deal.assumptions ?? []).map((a) => (
                <li key={a.id}>
                  <div className="font-medium">{a.label}{a.id === "roast_loss" ? `: ${Math.round(a.value * 100)}%` : ""}</div>
                  <div className="text-sm text-muted">{a.note}{a.known ? "" : " · labelled, not known"}</div>
                </li>
              ))}
            </ul>
            {losses.length > 0 && (
              <div className="mt-5 space-y-3 rounded-md bg-ground p-4 text-sm">
                <div className="font-medium">What if (from the engine&apos;s scenario table)</div>
                <label className="flex items-center gap-4">
                  Roast loss
                  <input type="range" min={0} max={losses.length - 1} step={1} value={Math.max(0, losses.indexOf(curLoss))}
                    onChange={(e) => setRoast(losses[Number(e.target.value)])} className="flex-1 accent-green" />
                  <span className="num w-10 font-semibold">{Math.round(curLoss * 100)}%</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  Steamline pays in
                  {[30, 60, 90].map((d) => (
                    <button key={d} onClick={() => setDays(d)}
                      className={`num rounded-md border px-3 py-1 ${days === d ? "border-green bg-green text-paper" : "border-line bg-paper"}`}>
                      {d} days
                    </button>
                  ))}
                </div>
                {pick ? (
                  <p className="num">
                    Lowest balance <span className={`font-semibold ${pick.low_pence < 0 ? "text-alert" : "text-green"}`}>{gbp(pick.low_pence)}</span> on {fmtDate(pick.low_date)}
                    {pick.extra_cash_pence > 0 && <> · extra cash needed <span className="font-semibold">{gbp(pick.extra_cash_pence)}</span></>}
                  </p>
                ) : (
                  <p className="text-muted">No engine scenario for this combination.</p>
                )}
                <VoiceAsk onConfirm={(s) => { setDays(s.payment_days); setRoast(s.roast_loss); }} />
              </div>
            )}
          </Section>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <Section title="What I can't tell" code="E1">
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {(deal.cant_tell ?? []).map((c) => <li key={c}>{c}</li>)}
              </ul>
            </Section>
            <Section title="One question for Maya" code="E2">
              <p className="font-medium">{deal.question_for_maya?.text}</p>
              <p className="mt-2 text-sm text-muted">{deal.question_for_maya?.why}</p>
            </Section>
          </div>

          <Section title="Draft reply to Maya" code="F1">
            {!draft ? (
              <button onClick={() => runDraft()} className="rounded-md bg-green px-4 py-2 font-medium text-paper">Draft reply</button>
            ) : draft.status === "working" ? (
              <p className="text-muted">Drafting and checking…</p>
            ) : (
              <div className="space-y-3">
                {draft.replayed && <p className="text-xs text-muted">Replayed draft: no model key configured.</p>}
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6}
                  className="w-full rounded-md border border-line bg-ground p-3 text-sm" />
                {draft.status === "ok" && <p className="text-sm font-medium text-green">Every £ and date checked against computed figures.</p>}
                {draft.status === "rejected" && (
                  <div className="text-sm text-alert">
                    <p className="font-medium">Not matching a computed figure:</p>
                    <ul className="list-disc pl-5">{(draft.unmatched ?? []).map((u) => <li key={u.text}>{u.text}</li>)}</ul>
                  </div>
                )}
                {draft.status === "error" && <p className="text-sm text-alert">Draft failed: {draft.error}</p>}
                <button onClick={() => runDraft(text)} className="rounded-md border border-green px-4 py-2 text-sm font-medium text-green">Re-check my edit</button>
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-6">
          <div className="sticky top-6 space-y-6">
            <div className="hidden lg:block"><Section title="Sign-off" code="Z1">
              <div className="grid gap-2">
                <button disabled={busy} onClick={() => decide("approve")} className="rounded-md bg-green px-4 py-2 font-medium text-paper hover:opacity-90">Approve</button>
                <button disabled={busy} onClick={() => decide("edit")} className="rounded-md border border-green px-4 py-2 font-medium text-green hover:bg-green-soft">Edit</button>
                <button disabled={busy} onClick={() => decide("hold")} className="rounded-md border border-line px-4 py-2 font-medium hover:bg-ground">Hold</button>
              </div>
            </Section></div>
            <Section title="Just decided" code="Z2">
              {decided.length === 0 ? (
                <p className="text-sm text-muted">Nothing yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {decided.map((d, i) => (
                    <li key={i} className="border-b border-line pb-2">
                      <span className="font-medium capitalize">{d.action}</span> {d.item} <span className="num text-muted">{d.at}</span>
                      <div className={d.saved.startsWith("Saved") ? "font-medium text-green" : "font-medium text-alert"}>{d.saved}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </aside>
      </main>}

      {tab === "deal" && (
        <div className="fixed inset-x-0 bottom-0 z-[5] grid grid-cols-3 gap-2 border-t border-ink bg-paper px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          <button disabled={busy} onClick={() => decide("approve")} className="min-h-11 rounded-md bg-green px-3 font-medium text-paper">Approve</button>
          <button disabled={busy} onClick={() => decide("edit")} className="min-h-11 rounded-md border border-green px-3 font-medium text-green">Edit</button>
          <button disabled={busy} onClick={() => decide("hold")} className="min-h-11 rounded-md border border-line px-3 font-medium">Hold</button>
        </div>
      )}

      {drawer && (
        <div className="fixed inset-0 z-10 flex justify-end bg-ink/20" onClick={() => setDrawer(null)}>
          <div className="h-full w-full max-w-[440px] overflow-y-auto border-l border-line bg-paper p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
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
