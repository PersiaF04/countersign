"use client";

// One case, any kind: alerts (money first), question and verdict, key figures, the case's modules, evidence (collapsed),
// draft reply, sign-off. Names and figures come from the Case (lib/cases.ts); deal-only panels read case.raw.
import { useEffect, useState } from "react";
import { Drawer as Sheet } from "vaul";

import { STATUS_PILL, morphName, type Case } from "../lib/cases";
import { gbp as money } from "../lib/scenario";
import type { Deal, Figure, Source } from "../lib/deal";
import VoiceAsk from "./VoiceAsk";
import ReceiptsTab from "./ReceiptsTab";
import AgentRun from "./AgentRun";
import MobileMore from "./MobileMore";
import SourceDrawer from "./SourceDrawer";
import { Cascade, CascadeItem, Reveal, Tally } from "../lib/motion";
import ExportNote from "./ExportNote";
import SourcePeek from "./SourcePeek";
import UndoToast from "./UndoToast";
import { queueWithUndo, showToast } from "../lib/toast";
import { typeOn } from "../lib/typeOn";
import type { Unmatched } from "../lib/figureCheck";
import { record } from "../lib/notifications";
import { FIRM, REVIEWER } from "../lib/firm";

type Draft = { status: string; draft?: string; unmatched?: Unmatched[]; replayed?: boolean; error?: string };
type Decided = { item: string; action: string; at: string; saved: string };
type Drawer = { title: string; sources: Source[]; how?: string; display?: string };
type CisRow = { invoice: string; gross: number; labour: number; net_paid: number; cis_taken: number; rate: number; over: number; sources: Source[] };

const REPO = "https://github.com/PersiaF04/countersign/blob/main/data/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
const where = (s: Source) =>
  [s.row && `row ${s.row}`, s.page && `page ${s.page}`, s.line && `line ${s.line}`, s.message_id && `message ${s.message_id}`, s.cell && `cell ${s.cell}`]
    .filter(Boolean)
    .join(", ");
const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + Math.round(Math.abs(p) / 100).toLocaleString("en-GB");
const pounds = (p: number) => "£" + (p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 });
// Open the Evidence disclosure first when the target sits inside it.
const scrollTo = (id: string) => {
  const el = document.getElementById(id);
  const box = el?.closest("details");
  if (box) box.open = true;
  el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
};
const cap = (a: string) => a[0].toUpperCase() + a.slice(1);
const KIND: Partial<Record<string, string>> = { "deal-check": "Deal check", "cis-check": "CIS check", "vat-check": "VAT check", "receipts-chase": "Receipts chase", "tax-check": "Tax set-aside", "channel-check": "Channel check", "tax-bill-check": "Tax bill check" };
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
// Engine prose: show ISO dates as "9 Feb 2027" and keep money and dates from breaking across lines.
const Prose = ({ t }: { t: string }) => (
  <>
    {t.split(/(-?£[\d,]+(?:\.\d+)?|\d{4}-\d{2}-\d{2})/).map((p, i) =>
      i % 2 ? <span key={i} className="num whitespace-nowrap">{/^\d{4}-/.test(p) ? fmtDate(p) : p}</span> : p,
    )}
  </>
);

// A black card (Karthik's design): Arimo title left. The code only names the anchor target now.
function Section({ title, code, children }: { title: string; code?: string; children: React.ReactNode }) {
  return (
    <CascadeItem as="section" id={code && `sec-${code}`} className="on-dark card min-w-0 scroll-mt-16">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="card-title">{title}</h2>
      </div>
      {children}
    </CascadeItem>
  );
}

// A figure is a ledger line: label left, amount right in the mono column; the line opens its evidence.
function Chip({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  return (
    <button aria-haspopup="dialog"
      onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="group relative flex w-full items-baseline justify-between gap-4 border-b border-line py-3 text-left transition-colors duration-150 hover:bg-green-soft"
    >
      <span className="min-w-0 break-words text-body text-muted group-hover:text-ink"><Prose t={f.label} /></span>
      <span className={`num shrink-0 text-lg ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</span>
      <SourcePeek sources={f.sources} />
    </button>
  );
}

// KPI tile (Karthik's KPI strip): small grey label, mono figure; the tile opens its evidence.
function Tile({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  return (
    <button aria-haspopup="dialog"
      onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="group relative flex min-w-0 flex-col justify-between gap-2 rounded-[5px] border border-line bg-ground p-3 text-left transition-colors duration-150 hover:border-[#555]"
    >
      <span className="break-words text-caption leading-snug text-muted"><Prose t={f.label} /></span>
      <span className={`num text-title tracking-[-0.5px] ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</span>
      <SourcePeek sources={f.sources} />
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

export default function CaseView({ c }: { c: Case }) {
  const deal = c.kind === "deal-check" ? (c.raw as Deal) : null;
  const cis = c.modules.cis ? ((c.raw as { cis?: CisRow[] }).cis ?? []) : [];
  const item = deal ? "deal" : `case:${c.id}`;
  const first = c.client.contact.split(" ")[0];
  const kind = KIND[c.kind] ?? c.kind.replace(/-/g, " ");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [roast, setRoast] = useState<number | null>(null);
  const [decided, setDecided] = useState<Decided[]>([]);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const [fresh, setFresh] = useState<Decided | null>(null);
  const [days, setDays] = useState(60);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [tab, setTab] = useState<"deal" | "receipts">("deal");
  const [editing, setEditing] = useState(false);

  // Workspace sidebar links: "#receipts" opens the Receipts tab, "#sec-XX" returns to the case.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (h === "#receipts") setTab("receipts");
      else if (h.startsWith("#sec-")) {
        setTab("deal");
        setTimeout(() => scrollTo(h.slice(1)), 0);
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
      if (j.draft !== undefined) { if (edited === undefined) { setTyping(true); typeOn(j.draft, setText, () => setTyping(false)); } else setText(j.draft); }
    } catch (e) {
      setDraft({ status: "error", error: String(e) });
    }
  }

  async function decide(action: string, it = item) {
    const from = document.activeElement as HTMLElement | null;
    setBusy(true);
    let saved = "Not saved: request failed";
    let id: string | number | null = null;
    // Logged before the request so the queue still sees it if the page is closing (keepalive sends it anyway).
    record({ kind: "decision", item: it, action, saved: "sent", at: new Date().toISOString() });
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          item: it, action, by: REVIEWER, at: new Date().toISOString(), case_id: c.id, client_id: c.client.id,
          ...((action === "approve" || action === "edit") && text.trim() && draft?.status === "ok" && text === draft.draft && { text }),
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      id = j.persisted ? j.id ?? null : null;
      saved = j.persisted ? `Saved via ${j.via}` : j.error ? `Not saved: ${j.error}` : "Not saved: no decision store connected, shown here only";
    } catch {
      record({ kind: "decision", item: it, action, saved: "failed", at: new Date().toISOString() });
    }
    const row = { item: it, action, at: new Date().toLocaleTimeString("en-GB"), saved };
    setDecided((d) => [row, ...d]);
    setFresh(row);
    setBusy(false);
    // Disabling the pressed button drops keyboard focus to <body>; put it back once re-enabled.
    requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); });
    return { saved, id };
  }

  function queue(action: string, it = item) {
    const from = document.activeElement as HTMLElement | null;
    const label = cap(action);
    const done = () => { setQueued(false); requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); }); };
    setQueued(true);
    queueWithUndo(label, async () => {
      const { saved, id } = await decide(action, it);
      showToast({ text: `${label}: ${saved}${id != null ? ` #${id}` : ""}`, tone: saved.startsWith("Saved") ? "ok" : "pending" });
      done();
    }, done);
  }

  const open = (d: Drawer) => setDrawer(d);
  const roastA = deal?.assumptions?.find((a) => a.id === "roast_loss");
  const scen = deal?.scenarios ?? [];
  const losses = [...new Set(scen.map((s) => s.roast_loss))].sort();
  const curLoss = roast ?? roastA?.value ?? losses[0];
  const pick = scen.find((s) => s.payment_days === days && Math.abs(s.roast_loss - curLoss) < 1e-9);
  const email = deal?.trigger?.email;
  const dip = c.figures.find((f) => f.id === "bank.mid_month_dip");
  const mine = decided.find((d) => d.item === item);
  const pill = STATUS_PILL[c.status];
  const LABEL: Record<string, string> = { approve: "Approve and save", edit: "Edit", hold: "Hold payment" };
  // With a draft to edit, Edit opens it in a bottom sheet; approving there signs the checked edit.
  const edit = () => { setEditing(true); if (!draft) runDraft(); };
  const signOff = (extra = "") => ["approve", "edit", "hold"].map((a) => (
    <button key={a} disabled={busy || queued} onClick={() => (a === "edit" && deal ? edit() : queue(a))} aria-haspopup={a === "edit" && deal ? "dialog" : undefined} aria-label={`${LABEL[a]}: ${kind.toLowerCase()} for ${c.client.name}`}
      className={`${a === "approve" ? `btn-light primary-action ${extra && "flex-1"}` : `btn-ghost ${extra && "px-3"}`} text-caption! ${extra}`}>{LABEL[a]}</button>
  ));

  const editor = (
    <>
      {!deal ? (
        <p className="text-body text-muted">No drafted reply: the engine builds none for this case.</p>
      ) : !draft ? (
        <button onClick={() => runDraft()} className="btn-ghost text-caption! max-md:min-h-11!">Draft reply</button>
      ) : draft.status === "working" ? (
        <p className="text-muted">Drafting and checking…</p>
      ) : (
        <div className="space-y-3">
          {draft.replayed && <p className="text-caption text-muted">Replayed draft: no model key configured.</p>}
          <div className="rounded-[8px] border border-line bg-ground p-3 text-ink">
            <p className="mb-2 text-caption text-muted">Draft · editable</p>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label={`Draft reply to ${first}`} readOnly={typing}
              className="block w-full resize-y bg-transparent text-body leading-relaxed text-ink outline-none max-md:text-body-lg" />
          </div>
          {draft.status === "ok" && <p className="rounded-[3px] bg-green-soft px-3 py-2 text-caption text-green">Every £ and date checked against computed figures.</p>}
          {draft.status === "rejected" && (
            <div className="rounded-[3px] bg-alert-soft px-3 py-2 text-caption text-alert">
              <p>Not matching a computed figure:</p>
              <ul className="list-disc pl-5">{(draft.unmatched ?? []).map((u) => <li key={u.text} className="num">{u.text}</li>)}</ul>
            </div>
          )}
          {draft.status === "error" && <p className="text-body text-alert">Draft failed: {draft.error}</p>}
          <button onClick={() => runDraft(text)} disabled={typing} className="btn-ghost text-caption! max-md:min-h-11!">Re-check my edit</button>
        </div>
      )}
    </>
  );
  return (
    <div className="min-h-screen pb-24 lg:pb-0 max-md:[&_.btn-light]:min-h-11! max-md:[&_.btn-ghost]:min-h-11! max-md:[&_a.pill]:min-h-11! max-md:[&_button.pill]:min-h-11! max-md:[&_a.pill]:px-3! max-md:[&_button.pill]:px-3! max-md:[&_form_input]:min-h-11!">
      {deal?.fixture && (
        <div className="bg-ink px-6 py-2 text-center text-body text-paper">Sample data: engine output pending</div>
      )}
      <header className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4 max-md:gap-2 max-md:pb-2">
          <div className="min-w-0">
            <p className="mb-2 text-caption text-muted">{FIRM} · {tab === "deal" ? kind : "Receipts"} · {c.client.name}</p>
            <h1 className="display-title text-display max-md:text-title" style={tab === "deal" ? { viewTransitionName: morphName(c.id, "title") } : undefined}>{tab === "deal" ? c.title : c.client.name}</h1>
            {tab === "deal" && (pill || c.atRisk > 0) && (
              <p className="mt-2 flex flex-wrap items-center gap-3 text-caption">
                {pill && <span className={`pill ${pill[0]}`} style={{ viewTransitionName: morphName(c.id, "pill") }}><span className="sr-only">Status: </span>{pill[1]}</span>}
                {c.atRisk > 0 && (
                  <button aria-haspopup="dialog" onClick={() => open({ title: "Money at risk", display: money(c.atRisk), sources: c.alerts.flatMap((a) => a.amount?.sources ?? []), how: c.alerts.filter((a) => a.amount).map((a) => `${a.title}: ${a.amount!.display}`).join(" + ") })}
                    className="min-h-11 text-left underline decoration-dotted underline-offset-2 md:min-h-0"><Tally pence={c.atRisk} className="text-alert" /> <span className="text-muted">at risk</span></button>
                )}
              </p>
            )}
            {tab === "deal" && <p className="mt-2 max-w-[700px] text-body text-ink max-md:hidden">Every figure is checked against the books. Clear any alert first, read the verdict, then approve, edit or hold.</p>}
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end max-md:w-full max-md:flex-row max-md:items-center max-md:justify-between">
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 text-caption max-md:flex max-md:flex-wrap">
            <dt className="text-muted">Prepared for</dt><dd className="font-medium">{c.client.contact}</dd>
            <dt className="text-muted">Reviewer</dt><dd className="font-medium">{REVIEWER}</dd>
            {c.due && <><dt className="text-muted">Reply by</dt><dd className="num font-medium">{fmtDate(c.due)}</dd></>}
          </dl>
          {deal && tab === "deal" && <ExportNote deal={deal} decided={decided} />}
          </div>
        </div>
        {deal && <nav aria-label="Case views" className="mt-3 flex gap-6 border-b border-line">
          {(["deal", "receipts"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}
              className={`-mb-px border-b-2 py-2 text-body font-medium max-md:min-h-11 max-md:text-body transition-colors duration-150 ${tab === t ? "border-amber text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "deal" ? kind : "Receipts"}
            </button>
          ))}
          <a href={`/client/${c.client.id}`} className="self-center py-2 text-body font-medium text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline max-md:min-h-11 max-md:content-center">{first}&apos;s view</a>
        </nav>}
      </header>

      {tab === "receipts" ? <ReceiptsTab open={open} /> : <Cascade as="main" className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_288px]">
        <div className="flex min-w-0 flex-col gap-3">
          {c.alerts.length > 0 && (
            <div id="sec-A0" className="rise-in scroll-mt-16 overflow-hidden rounded-[5px] border border-alert bg-alert-soft">
              <div className="bg-alert-strong px-4 py-2 text-caption font-bold uppercase tracking-[0.08em] text-white">
                {c.alerts.length > 1 ? `Stop: ${c.alerts.length} checks before replying` : c.alerts[0].payment_held ? "Stop: payment held" : "Stop: check before replying"}
              </div>
              {c.alerts.map((a) => (
                <section key={a.id} role="alert" className="border-alert/40 not-first-of-type:border-t">
                  <span className="sr-only">Status: {a.payment_held ? "held" : "alert"}</span>
                  <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:gap-6">
                    <div className="min-w-0 flex-1">
                      <h2 className="display-title text-title">{a.title}</h2>
                      <p className="mt-2 max-w-2xl text-body"><Prose t={a.detail} /></p>
                      <p className="mt-2 text-body font-medium text-alert">{a.action}</p>
                    </div>
                    {a.amount && <div className="w-full sm:w-64"><Chip f={a.amount} open={open} /></div>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-alert/20 px-4 py-3 text-body">
                    <button className="text-caption text-muted underline decoration-line underline-offset-4 hover:text-ink max-md:min-h-11 max-md:content-center" aria-haspopup="dialog" onClick={() => open({ title: a.title, sources: a.sources ?? [] })}>Sources ({a.sources?.length ?? 0})</button>
                    {a.rule && <a className="text-caption text-muted underline decoration-line underline-offset-4 hover:text-ink max-md:min-h-11 max-md:content-center" href={a.rule.url} target="_blank" rel="noreferrer">{a.rule.name}</a>}
                    {a.payment_held ? <button disabled={busy || queued} onClick={() => queue("hold", `alert:${a.id}`)} aria-label={`Keep payment held: ${[a.invoice, a.amount?.display].filter(Boolean).join(" — ")}`} className="ml-auto min-h-8 rounded-[6px] border border-alert px-4 text-caption font-semibold text-white transition-colors duration-150 hover:bg-alert-strong max-md:min-h-11">Keep payment held</button> : null}
                  </div>
                </section>
              ))}
            </div>
          )}

          <Section title={`What ${first} asked`} code="R1">
            <div className="flex flex-wrap items-start gap-3">
              <div className="max-w-md rounded-[12px] rounded-tl-[3px] bg-[#1d2a20] px-4 py-3">
                <div className="mb-1 text-caption font-medium text-green">
                  {c.client.contact}{" "}
                  {c.ask.source ? (
                    <button aria-haspopup="dialog" onClick={() => open({ title: `${first}'s message`, sources: [c.ask.source!] })} className="num font-normal text-muted underline decoration-dotted underline-offset-2 hover:text-ink max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center">
                      {c.ask.when ? new Date(c.ask.when).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "Source"}
                    </button>
                  ) : null}
                </div>
                <p className="text-body">{c.ask.text}</p>
              </div>
              {email && (
                <a href={REPO + email.file} target="_blank" rel="noreferrer"
                  className="flex min-w-0 max-w-full items-center gap-2 rounded-[3px] bg-ground px-2 py-2 max-md:min-h-11 font-mono text-caption text-muted hover:bg-paper hover:text-ink">
                  <span className="rounded-[3px] bg-[#f1f1f1] px-2 py-px text-caption text-black">EML</span>
                  <span className="min-w-0 break-all">{email.file.split("/").pop()}</span>
                </a>
              )}
            </div>
          </Section>

          <Section title="Verdict" code="B1">
            <Reveal as="p" delay={160} className="display-title text-display text-green sm:text-display">{c.verdict.headline}</Reveal>
            <ol className="mt-4 border-t border-[#444]">
              {c.verdict.conditions.map((t, i) => (
                <li key={t} className="grid grid-cols-[2rem_minmax(0,1fr)] border-b border-line py-3 text-body text-ink max-md:text-body">
                  <span className="num text-muted">{String(i + 1).padStart(2, "0")}</span><span><Prose t={t} /></span>
                </li>
              ))}
            </ol>
            {deal && (
              <p className="num mt-3 text-caption text-muted">
                Offer: {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month from {fmtDate(deal.offer.start)}, paid at {deal.offer.payment_days} days, {deal.offer.months} months, price {deal.offer.price_fixed ? "fixed" : "variable"}.
              </p>
            )}
          </Section>

          <Section title="Key figures" code="B3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {c.figures.map((f) => <Tile key={f.id} f={f} open={open} />)}
            </div>
          </Section>

          {c.modules.cash && deal && (
            <Section title="Cash forecast by scenario" code="B2">
              <div className="rounded-[4px] border border-line bg-ground px-3 pb-2 pt-3">
                <CashChart s={deal.series} dip={dip?.pence} />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-caption text-muted">
                <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-green" />With the deal (60 days)</span>
                {deal.series.with_deal_30 && <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dotted border-green" />With the deal at 30 days</span>}
                <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dashed border-[#777]" />Current books</span>
                <span className="flex items-center gap-2"><span className="h-3 w-6 shrink-0 bg-alert/15" /><span>Usual mid-month dip (<span className="num">{dip?.display}</span>): below its top, overdrawn mid-month</span></span>
              </div>
              {losses.length > 0 && (
                <div className="mt-4 space-y-3 rounded-[5px] border border-line bg-ground p-4 text-body">
                  <div className="text-caption uppercase text-muted">What if · from the engine&apos;s scenario table</div>
                  <label className="flex items-center gap-4">
                    Roast loss
                    <input type="range" min={0} max={losses.length - 1} step={1} value={Math.max(0, losses.indexOf(curLoss))}
                      aria-valuetext={`${Math.round(curLoss * 100)}%`} onChange={(e) => setRoast(losses[Number(e.target.value)])} className="flex-1 accent-green max-md:h-11" />
                    <span className="num w-10 font-semibold">{Math.round(curLoss * 100)}%</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    Paid in
                    <span className="inline-flex gap-1 rounded-[3px] border border-[#333] bg-ground p-1">
                      {[30, 60, 90].map((d) => (
                        <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
                          className={`num rounded-[2px] px-3 py-1 text-caption max-md:min-h-11 max-md:text-body transition-colors duration-150 ${days === d ? "bg-white text-black" : "text-muted hover:text-ink"}`}>
                          {d} days
                        </button>
                      ))}
                    </span>
                  </div>
                  {pick ? (
                    <p>
                      Lowest balance <span className={`num font-semibold ${pick.low_pence < 0 ? "text-alert" : "text-green"}`}>{gbp(pick.low_pence)}</span> on <span className="num">{fmtDate(pick.low_date)}</span>
                      {pick.extra_cash_pence > 0 && <> · extra cash needed <span className="num font-semibold">{gbp(pick.extra_cash_pence)}</span></>}
                    </p>
                  ) : (
                    <p className="text-muted">No engine scenario for this combination.</p>
                  )}
                  <VoiceAsk onConfirm={(s) => { setDays(s.payment_days); setRoast(s.roast_loss); }} />
                </div>
              )}
            </Section>
          )}

          {cis.length > 0 && (
            <Section title="CIS by invoice" code="C2">
              {cis.map((r) => (
                <button key={r.invoice} aria-haspopup="dialog"
                  onClick={() => open({ title: `${r.invoice}: CIS at ${Math.round(r.rate * 100)}%`, sources: r.sources, display: pounds(r.over) + " over 20%", how: `${pounds(r.gross)} invoiced, ${pounds(r.net_paid)} paid, ${pounds(r.cis_taken)} CIS on ${pounds(r.labour)} labour` })}
                  className="group relative flex w-full flex-wrap items-baseline justify-between gap-x-4 border-b border-line py-3 text-left hover:bg-green-soft">
                  <span className="num text-body">{r.invoice}</span>
                  <span className="text-caption text-muted">paid <span className="num">{pounds(r.net_paid)}</span> of <span className="num">{pounds(r.gross)}</span> · CIS <span className="num">{Math.round(r.rate * 100)}%</span></span>
                  <span className={`num text-body-lg ${r.over > 0 ? "text-alert" : "text-ink"}`}>{pounds(r.over)}</span>
                  <SourcePeek sources={r.sources} />
                </button>
              ))}
            </Section>
          )}

          <details id="evidence" className="group min-w-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[5px] border border-line bg-ground px-4 text-caption font-medium text-ink transition-colors duration-150 hover:border-[#555] [&::-webkit-details-marker]:hidden">
              <span>Evidence: {deal ? "agent run, sources, assumptions, " : ""}what I can&apos;t tell</span>
              <span className="text-muted"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {deal && <AgentRun deal={deal} onDecided={(action, saved) => setDecided((d) => [{ item: "deal", action, at: new Date().toLocaleTimeString("en-GB"), saved }, ...d])} />}
              {deal?.flags?.length ? (
                <Section title="Flags" code="C1">
                  <MobileMore clamp="max-md:max-h-64"><ul className="flex flex-col">
                    {deal.flags.map((f) => (
                      <li key={f.id} className="flex flex-col gap-1 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
                        <div className="text-body font-medium max-md:text-body">{f.title}</div>
                        <div className="text-caption leading-relaxed text-muted max-md:text-body">{f.detail}</div>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {f.rule && <a className="text-caption text-muted underline decoration-line underline-offset-4 hover:text-ink max-md:min-h-11 max-md:content-center" href={f.rule.url} target="_blank" rel="noreferrer">{f.rule.name}</a>}
                          <button className="text-caption text-muted underline decoration-line underline-offset-4 hover:text-ink max-md:min-h-11 max-md:content-center" aria-haspopup="dialog" aria-label={`Sources: ${f.title}`} onClick={() => open({ title: f.title, sources: f.sources ?? [] })}>Sources</button>
                        </div>
                      </li>
                    ))}
                  </ul></MobileMore>
                </Section>
              ) : null}
              {deal?.assumptions?.length ? (
                <Section title="Assumptions" code="D1">
                  <MobileMore clamp="max-md:max-h-52"><ul className="flex flex-col">
                    {deal.assumptions.map((a) => (
                      <li key={a.id} className="border-b border-line py-3 first:pt-0">
                        <div className="text-body font-medium max-md:text-body">{a.label}{a.id === "roast_loss" ? `: ${Math.round(a.value * 100)}%` : ""}</div>
                        <div className="text-caption text-muted max-md:text-body">{a.note}{a.known ? "" : " · labelled assumption"}</div>
                      </li>
                    ))}
                  </ul></MobileMore>
                </Section>
              ) : null}
              <Section title="What I can't tell" code="E1">
                <ul className="list-disc space-y-1 pl-5 text-body text-muted max-md:text-body">
                  {c.cantTell.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </Section>
            </div>
          </details>

          {c.question && (
            <Section title={`One question for ${first}`} code="E2">
              <p className="text-body font-medium max-md:text-body">{c.question.text}</p>
              {c.question.why && <p className="mt-2 text-caption text-muted max-md:text-body">{c.question.why}</p>}
            </Section>
          )}

          <Section title={`Draft reply to ${first}`} code="F1">
            {editing ? <p className="text-body text-muted">Open in the editor below.</p> : editor}
          </Section>
        </div>

        <aside className="min-w-0 space-y-3">
          <div className="sticky top-4 space-y-3">
            <div className="hidden lg:block"><Section title="Sign-off" code="Z1">
              <div className="aprow pt-0">
                <span className="avatar" aria-hidden="true">{c.client.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold">{kind}</div>
                  {email && deal ? (
                    <button aria-haspopup="dialog" onClick={() => open({ title: "Offer email", sources: [{ file: email.file }] })} className="text-left text-caption text-muted underline decoration-dotted underline-offset-2 hover:text-ink"><span className="num">{deal.offer.kg_per_month.toLocaleString("en-GB")}</span> kg/month · reply by <span className="num">{fmtDate(deal.offer.reply_by)}</span></button>
                  ) : <div className="text-caption text-muted">{c.client.name}</div>}
                </div>
                <span className={`pill ${mine?.action === "approve" && mine.saved.startsWith("Saved") ? "ok" : "pending"}`}><span className="sr-only">{kind} status: </span>{mine?.action ?? "pending"}</span>
              </div>
              <div className="mt-3 grid gap-2">{signOff()}</div>
            </Section></div>
            <div aria-live="polite">{decided.length > 0 && <Section title="Just decided" code="Z2">
                <ul className="space-y-2 text-caption">
                  {decided.map((d, i) => (
                    <li key={i} onAnimationEnd={() => d === fresh && setFresh(null)} className={`border-b border-line pb-2 ${d === fresh ? "feed-in" : ""}`}>
                      <span className="font-medium capitalize">{d.action}</span> {d.item} <span className="num text-muted">{d.at}</span>
                      <div className={`pill mt-1 whitespace-normal ${d.saved.startsWith("Saved") ? "ok" : "pending"}`}><span className="sr-only">Status: </span>{d.saved}</div>
                    </li>
                  ))}
                </ul>
            </Section>}</div>
          </div>
        </aside>
      </Cascade>}

      {tab === "deal" && (
        <div className="on-dark fixed inset-x-0 bottom-0 z-[5] flex gap-2 border-t border-line px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          {signOff("min-h-11")}
        </div>
      )}

      <UndoToast />

      <Sheet.Root open={editing} onOpenChange={setEditing} repositionInputs={false} autoFocus>
        <Sheet.Portal>
          <Sheet.Overlay className="fixed inset-0 z-30 bg-black/45" />
          <Sheet.Content aria-describedby={undefined} className="on-dark fixed inset-x-0 bottom-0 z-30 mx-auto flex max-h-[90dvh] max-w-[640px] flex-col rounded-t-[14px] border border-edge-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none">
            <div aria-hidden="true" className="mx-auto my-3 h-1 w-10 shrink-0 rounded-full bg-edge-3" />
            <div className="mb-3 flex items-center justify-between gap-3">
              <Sheet.Title className="card-title">Edit reply to {first}</Sheet.Title>
              <Sheet.Close className="btn-ghost min-h-11! text-caption!">Close</Sheet.Close>
            </div>
            <div className="min-h-0 overflow-y-auto">{editor}</div>
            <button disabled={busy || queued || draft?.status !== "ok" || !text.trim() || text !== draft.draft} onClick={() => { setEditing(false); queue("edit"); }}
              className="btn-light primary-action mt-3 min-h-11! w-full text-body!">Approve this reply</button>
          </Sheet.Content>
        </Sheet.Portal>
      </Sheet.Root>

      {drawer && (
        <SourceDrawer labelledBy="drawer-title" onClose={() => setDrawer(null)}>
            <div className="flex items-start justify-between gap-3 border-b border-[#333] pb-3">
              <div className="min-w-0">
                <div className="text-caption uppercase text-muted">Source</div>
                <h3 id="drawer-title" className="card-title">{drawer.title}</h3>
                {drawer.display && <div className="num mt-1 text-title tracking-[-0.5px]">{drawer.display}</div>}
              </div>
              <button onClick={() => setDrawer(null)} className="btn-ghost text-caption!">Close</button>
            </div>
            {drawer.how && <p className="mt-4 rounded-[5px] border border-line bg-ground p-3 text-body text-muted max-md:text-body max-md:[overflow-wrap:anywhere]"><span className="font-medium text-ink">How: </span>{drawer.how}</p>}
            <ul className="mt-4 space-y-4">
              {drawer.sources.map((s, i) => (
                <li key={i} className="text-body">
                  <a href={srcUrl(s)} target="_blank" rel="noreferrer" className="inline-block max-w-full break-all rounded-[3px] bg-[#242424] px-2 py-1 font-mono text-caption text-muted hover:bg-white hover:text-black">{s.file}</a>
                  <div className="mt-1 font-mono text-caption text-muted max-md:break-all">{where(s)}</div>
                  {s.excerpt && <pre className="mt-2 whitespace-pre-wrap max-md:[overflow-wrap:anywhere] rounded-[5px] border border-line bg-ground p-3 font-mono text-caption leading-relaxed text-muted">{s.excerpt}</pre>}
                </li>
              ))}
            </ul>
        </SourceDrawer>
      )}
    </div>
  );
}
