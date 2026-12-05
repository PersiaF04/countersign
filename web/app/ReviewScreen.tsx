"use client";

import { useEffect, useState } from "react";

import type { Deal, Figure, Source } from "../lib/deal";
import VoiceAsk from "../components/VoiceAsk";
import ReceiptsTab from "../components/ReceiptsTab";
import AgentRun from "../components/AgentRun";
import ActivityLog, { DECISION_EVENT } from "../components/ActivityLog";
import ChatTrigger from "../components/ChatTrigger";
import MobileMore from "../components/MobileMore";
import SourceDrawer from "../components/SourceDrawer";
import { Reveal } from "../lib/motion";
import ExportNote from "../components/ExportNote";
import CommandPalette from "../components/CommandPalette";
import ShortcutSheet from "../components/ShortcutSheet";
import ScenarioGrid from "../components/ScenarioGrid";
import ActivityFeed from "../components/ActivityFeed";
import SourcePeek from "../components/SourcePeek";
import UndoToast from "../components/UndoToast";
import { queueWithUndo, showToast } from "../lib/toast";
import { publish } from "../lib/activity";
import { typeOn } from "../lib/typeOn";
import type { Unmatched } from "../lib/figureCheck";
import { record } from "../lib/notifications";
import { LoadError, PageSkeleton } from "../components/States";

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
const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
// Engine prose: show ISO dates as "9 Feb 2027" and keep money and dates from breaking across lines.
const Prose = ({ t }: { t: string }) => (
  <>
    {t.split(/(-?£[\d,]+(?:\.\d+)?|\d{4}-\d{2}-\d{2})/).map((p, i) =>
      i % 2 ? <span key={i} className="num whitespace-nowrap">{/^\d{4}-/.test(p) ? fmtDate(p) : p}</span> : p,
    )}
  </>
);

// A black card (Karthik's design): Arimo title left, the section code as a mono badge right.
function Section({ title, code, className = "", children }: { title: string; code?: string; className?: string; children: React.ReactNode }) {
  return (
    <Reveal as="section" id={code && `sec-${code}`} className={`on-dark card min-w-0 scroll-mt-16 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="card-title">{title}</h2>
        {code && <span className="pill">{code}</span>}
      </div>
      {children}
    </Reveal>
  );
}

// A figure is a ledger line: label left, amount right in the mono column; the line opens its evidence.
function Chip({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  return (
    <button aria-haspopup="dialog"
      onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="group relative flex w-full items-baseline justify-between gap-4 border-b border-line py-2.5 text-left transition-colors duration-150 hover:bg-green-soft"
    >
      <span className="min-w-0 break-words text-sm text-muted group-hover:text-ink"><Prose t={f.label} /></span>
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
      <span className="break-words text-[11px] leading-snug text-muted"><Prose t={f.label} /></span>
      <span className={`num text-[20px] tracking-[-0.5px] ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</span>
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

export default function ReviewScreen() {
  const [deal, setDeal] = useState<Deal | null>(null);
  const [err, setErr] = useState("");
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
  // Phones keep the working (chat, agent run, figures, scenarios) behind one toggle.
  const [more, setMore] = useState(false);
  const later = `order-1 ${more ? "" : "max-md:hidden"}`;

  // Workspace sidebar links: "#receipts" opens the Receipts tab, "#sec-XX" returns to the deal check.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (h === "#receipts") setTab("receipts");
      else if (h.startsWith("#sec-")) {
        setTab("deal");
        if (document.getElementById(h.slice(1))?.offsetParent === null) setMore(true);
        setTimeout(() => scrollTo(h.slice(1)), 50);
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
      publish(`Draft ${j.status}${j.replayed ? " (replayed, no model key)" : ""}${j.unmatched?.length ? `: ${j.unmatched.length} figure(s) not matching` : ""}`, j.status === "ok" ? "ok" : j.status === "rejected" || j.status === "error" ? "alert" : "info", "draft");
    } catch (e) {
      setDraft({ status: "error", error: String(e) });
      publish(`Draft failed: ${String(e)}`, "alert", "draft");
    }
  }

  useEffect(() => {
    fetch("/data/deal.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDeal)
      .catch((e) => setErr(`Could not load deal.json (${e})`));
  }, []);

  async function decide(action: string, item = "deal") {
    const from = document.activeElement as HTMLElement | null;
    setBusy(true);
    let saved = "Not saved: request failed";
    let id: string | number | null = null;
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item, action, by: "Fiona", at: new Date().toISOString() }),
      });
      const j = await r.json();
      id = j.persisted ? j.id ?? null : null;
      saved = j.persisted ? `Saved via ${j.via}` : j.error ? `Not saved: ${j.error}` : "Not saved: no decision store connected, shown here only";
    } catch {}
    publish(`${action} ${item}: ${saved}`, saved.startsWith("Saved") ? "ok" : "pending", "decision");
    const row = { item, action, at: new Date().toLocaleTimeString("en-GB"), saved };
    setDecided((d) => [row, ...d]);
    setFresh(row);
    window.dispatchEvent(new Event(DECISION_EVENT));
    record({ kind: "decision", item, action, saved, at: new Date().toISOString() });
    setBusy(false);
    // Disabling the pressed button drops keyboard focus to <body>; put it back once re-enabled.
    requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); });
    return { saved, id };
  }

  function queue(action: string) {
    const from = document.activeElement as HTMLElement | null;
    const label = action[0].toUpperCase() + action.slice(1);
    const done = () => { setQueued(false); requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); }); };
    setQueued(true);
    queueWithUndo(label, async () => {
      const { saved, id } = await decide(action);
      showToast({ text: `${label}: ${saved}${id != null ? ` #${id}` : ""}`, tone: saved.startsWith("Saved") ? "ok" : "pending" });
      done();
    }, done);
  }

  if (err) return <LoadError title="Couldn't load the deal check" detail={err} />;
  if (!deal) return <PageSkeleton label="Loading deal check" />;

  const roastA = deal.assumptions?.find((a) => a.id === "roast_loss");
  const open = (d: Drawer) => setDrawer(d);
  const scen = deal.scenarios ?? [];
  const losses = [...new Set(scen.map((s) => s.roast_loss))].sort();
  const curLoss = roast ?? roastA?.value ?? losses[0];
  const pick = scen.find((s) => s.payment_days === days && Math.abs(s.roast_loss - curLoss) < 1e-9);
  const email = deal.trigger?.email;

  return (
    <div className="min-h-screen pb-24 lg:pb-0 max-md:[&_.btn-light]:min-h-11! max-md:[&_.btn-ghost]:min-h-11! max-md:[&_a.pill]:min-h-11! max-md:[&_button.pill]:min-h-11! max-md:[&_a.pill]:px-3! max-md:[&_button.pill]:px-3! max-md:[&_form_input]:min-h-11!">
      {deal.fixture && (
        <div className="bg-ink px-6 py-2 text-center text-sm text-paper">Sample data: engine output pending</div>
      )}
      <header className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-3.5">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="pill">Keane &amp; Keith</span>
              <span className="pill">{tab === "deal" ? "Deal check" : "Receipts"}</span>
              <span className="pill">Larkhall Coffee Roasters</span>
            </div>
            {tab === "deal" ? (
              <>
                <h1 className="display-title text-[24px] sm:text-[28px]">Can Maya take Steamline&apos;s {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month order?</h1>
                <p className="mt-1.5 max-w-[700px] text-[13px] text-ink max-md:text-sm">Every figure is checked against the books. Clear the red alert, read the verdict, then approve, edit or hold.</p>
              </>
            ) : (
              <h1 className="display-title text-[24px] sm:text-[28px]">Larkhall Coffee Roasters</h1>
            )}
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted">Prepared for</dt><dd className="font-medium">Maya, owner</dd>
            <dt className="text-muted">Reviewer</dt><dd className="font-medium">Fiona</dd>
            <dt className="text-muted">Reply to Steamline by</dt><dd className="num font-medium">{fmtDate(deal.offer.reply_by)}</dd>
          </dl>
          {tab === "deal" && <ExportNote deal={deal} decided={decided} />}
          </div>
        </div>
        <nav aria-label="Case views" className="mt-3 flex gap-5 border-b border-line">
          {(["deal", "receipts"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}
              className={`-mb-px border-b-2 py-2 text-[13px] font-medium max-md:min-h-11 max-md:text-sm transition-colors duration-150 ${tab === t ? "border-amber text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "deal" ? "Deal check" : "Receipts"}
            </button>
          ))}
          <CommandPalette deal={deal} open={open} closeDrawer={() => setDrawer(null)} setTab={setTab} decide={decide} busy={busy || queued} />
          <ShortcutSheet setTab={setTab} />
          <a href="/maya" className="self-center py-2 text-[13px] font-medium text-muted transition-colors duration-150 hover:text-ink max-md:min-h-11 max-md:content-center">Client view</a>
        </nav>
      </header>

      {tab === "receipts" ? <ReceiptsTab open={open} /> : <main className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_288px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Section title="What Maya asked" code="R1" className="-order-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="max-w-md rounded-[12px] rounded-tl-[3px] bg-[#1d2a20] px-4 py-3">
                <div className="mb-1 text-xs font-medium text-green">Maya · WhatsApp <span className="num font-normal text-muted">{deal.trigger?.when ? new Date(deal.trigger.when).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : ""}</span></div>
                <p className="text-[13px] max-md:text-sm">{deal.trigger?.chat_line}</p>
              </div>
              {email && (
                <a href={REPO + email.file} target="_blank" rel="noreferrer"
                  className="flex min-w-0 max-w-full items-center gap-2 rounded-[3px] bg-ground px-2 py-1.5 max-md:min-h-11 font-mono text-[11px] text-[#ccc] hover:bg-paper hover:text-ink">
                  <span className="rounded-[3px] bg-[#f1f1f1] px-1.5 py-px text-[10px] text-black">EML</span>
                  <span className="min-w-0 break-all">{email.file.split("/").pop()}</span>
                </a>
              )}
            </div>
          </Section>

          <div className={`min-w-0 ${later}`}><ChatTrigger deal={deal} open={open} /></div>
          {deal.alerts.map((a) => (
            <section key={a.id} id="sec-A0" role="alert" className="alert-pulse rise-in -order-3 scroll-mt-16 overflow-hidden rounded-[5px] border border-alert bg-alert-soft shadow-[0_0_32px_-12px_rgba(229,72,58,0.6)]">
              <div className="flex items-center justify-between gap-4 bg-alert-strong px-3.5 py-2 text-white">
                <span className="flex items-center gap-2"><span className="avatar h-6 w-6 rounded-[5px] border-white/30 bg-white/15 text-[10px] text-white" aria-hidden="true">BC</span><span className="text-[11px] font-bold uppercase tracking-[0.08em]">Stop: payment held</span></span>
                <span className="pill held border-white/40"><span className="sr-only">Status: </span>held · A0</span>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-4 p-3.5 sm:gap-6">
                <div className="min-w-0 flex-1">
                  <h2 className="display-title text-[20px] sm:text-[22px]">{a.title}</h2>
                  <p className="mt-2 max-w-2xl text-[13px] max-md:text-sm"><Prose t={a.detail} /></p>
                  <p className="mt-2 text-[13px] font-medium text-alert max-md:text-sm">{a.action}</p>
                </div>
                {a.amount && <div className="w-full sm:w-64"><Chip f={a.amount} open={open} /></div>}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-alert/20 px-3.5 py-2.5 text-sm">
                <button className="pill hover:text-ink" aria-haspopup="dialog" onClick={() => open({ title: a.title, sources: a.sources ?? [] })}>Sources ({a.sources?.length ?? 0})</button>
                {a.rule && <a className="pill whitespace-normal hover:text-ink" href={a.rule.url} target="_blank" rel="noreferrer">{a.rule.name}</a>}
                <button disabled={busy} onClick={() => decide("hold", `alert:${a.id}`)} aria-label={`Keep payment held: ${[a.invoice, a.amount?.display].filter(Boolean).join(" — ")}`} className="ml-auto min-h-8 rounded-[6px] bg-alert-strong px-3.5 max-md:min-h-11 text-[13px] font-semibold text-white hover:opacity-90">Keep payment held</button>
              </div>
            </section>
          ))}
          {/* Order: question, verdict, alert, cash low, draft; the working follows (behind a toggle on phones). */}
          <div className={`min-w-0 ${later}`}><AgentRun deal={deal} onDecided={(action, saved) => setDecided((d) => [{ item: "deal", action, at: new Date().toLocaleTimeString("en-GB"), saved }, ...d])} /></div>

          <Section title="Verdict" code="B1" className="-order-4">
            <Reveal as="p" delay={160} className="display-title text-[24px] text-green sm:text-[28px]">
              {deal.verdict.headline ?? (deal.verdict.answer === "yes_only_if" ? "Yes, only if…" : deal.verdict.answer)}
            </Reveal>
            <ol className="mt-4 border-t border-[#444]">
              {deal.verdict.conditions.map((c, i) => (
                <li key={c} className="grid grid-cols-[2rem_minmax(0,1fr)] border-b border-line py-2.5 text-[13px] text-[#ddd] max-md:text-sm">
                  <span className="num text-muted">{String(i + 1).padStart(2, "0")}</span><span><Prose t={c} /></span>
                </li>
              ))}
            </ol>
            <p className="num mt-3 text-[11px] text-muted">
              Offer: {deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month from {fmtDate(deal.offer.start)}, paid at {deal.offer.payment_days} days, {deal.offer.months} months, price {deal.offer.price_fixed ? "fixed" : "variable"}.
            </p>
          </Section>

          <Section title="Cash forecast by scenario" code="B2" className="-order-2">
            <div className="rounded-[4px] border border-line bg-ground px-3 pb-2 pt-3">
              <CashChart s={deal.series} dip={deal.figures.find((f) => f.id === "bank.mid_month_dip")?.pence} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[10px] text-[#888]">
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-green" />With the deal (60 days)</span>
              {deal.series.with_deal_30 && <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dotted border-green" />With the deal at 30 days</span>}
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 border-t-2 border-dashed border-[#777]" />Current books</span>
              <span className="flex items-center gap-2"><span className="h-3 w-6 shrink-0 bg-alert/15" /><span>Usual mid-month dip (<span className="num">{deal.figures.find((f) => f.id === "bank.mid_month_dip")?.display}</span>): below its top, overdrawn mid-month</span></span>
            </div>
          </Section>

          <Section title="Key figures" code="B3" className={later}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {deal.figures.map((f) => <Tile key={f.id} f={f} open={open} />)}
            </div>
          </Section>

          <Section title="Flags" code="C1" className={later}>
            <MobileMore clamp="max-md:max-h-64"><ul className="flex flex-col">
              {(deal.flags ?? []).map((f) => (
                <li key={f.id} className="flex flex-col gap-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="text-[13px] font-medium max-md:text-sm">{f.title}</div>
                  <div className="text-xs leading-relaxed text-[#aaa] max-md:text-sm">{f.detail}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5 max-md:gap-2">
                    {f.rule && <a className="pill whitespace-normal hover:text-ink" href={f.rule.url} target="_blank" rel="noreferrer">{f.rule.name}</a>}
                    <button className="pill hover:text-ink" aria-haspopup="dialog" aria-label={`Sources: ${f.title}`} onClick={() => open({ title: f.title, sources: f.sources ?? [] })}>Sources</button>
                  </div>
                </li>
              ))}
            </ul></MobileMore>
          </Section>

          <Section title="Assumptions" code="D1" className={later}>
            <MobileMore clamp="max-md:max-h-52"><ul className="flex flex-col">
              {(deal.assumptions ?? []).map((a) => (
                <li key={a.id} className="border-b border-line py-2.5 first:pt-0">
                  <div className="text-[13px] font-medium max-md:text-sm">{a.label}{a.id === "roast_loss" ? `: ${Math.round(a.value * 100)}%` : ""}</div>
                  <div className="text-xs text-[#aaa] max-md:text-sm">{a.note}{a.known ? "" : " · labelled assumption"}</div>
                </li>
              ))}
            </ul></MobileMore>
            <ScenarioGrid scenarios={scen} current={{ payment_days: days, roast_loss: curLoss }} onPick={(k) => { setDays(k.payment_days); setRoast(k.roast_loss); }} />
            {losses.length > 0 && (
              <div className="mt-4 space-y-3 rounded-[5px] border border-line bg-ground p-4 text-sm">
                <div className="font-mono text-[10px] uppercase text-[#777]">What if · from the engine&apos;s scenario table</div>
                <label className="flex items-center gap-4">
                  Roast loss
                  <input type="range" min={0} max={losses.length - 1} step={1} value={Math.max(0, losses.indexOf(curLoss))}
                    aria-valuetext={`${Math.round(curLoss * 100)}%`} onChange={(e) => setRoast(losses[Number(e.target.value)])} className="flex-1 accent-green max-md:h-11" />
                  <span className="num w-10 font-semibold">{Math.round(curLoss * 100)}%</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  Steamline pays in
                  <span className="inline-flex gap-0.5 rounded-[3px] border border-[#333] bg-ground p-0.5">
                    {[30, 60, 90].map((d) => (
                      <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
                        className={`num rounded-[2px] px-2.5 py-1 text-[11px] max-md:min-h-11 max-md:px-3 max-md:text-[13px] transition-colors duration-150 ${days === d ? "bg-white text-black" : "text-[#999] hover:text-ink"}`}>
                        {d} days
                      </button>
                    ))}
                  </span>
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

          <div className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${later}`}>
            <Section title="What I can't tell" code="E1">
              <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#ccc] max-md:text-sm">
                {(deal.cant_tell ?? []).map((c) => <li key={c}>{c}</li>)}
              </ul>
            </Section>
            <Section title="One question for Maya" code="E2">
              <p className="text-[13px] font-medium max-md:text-sm">{deal.question_for_maya?.text}</p>
              <p className="mt-2 text-xs text-[#aaa] max-md:text-sm">{deal.question_for_maya?.why}</p>
            </Section>
          </div>

          <Section title="Draft reply to Maya" code="F1" className="-order-1">
            {!draft ? (
              <button onClick={() => runDraft()} className="btn-light">Draft reply</button>
            ) : draft.status === "working" ? (
              <p className="text-muted">Drafting and checking…</p>
            ) : (
              <div className="space-y-3">
                {draft.replayed && <p className="font-mono text-[11px] text-muted">Replayed draft: no model key configured.</p>}
                <div className="rounded-[8px] border border-line bg-ground p-3 text-ink">
                  <span className="pill pending mb-1.5">Draft · editable</span>
                  <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Draft reply to Maya" readOnly={typing}
                    className="block w-full resize-y bg-transparent text-[13px] leading-relaxed text-ink outline-none max-md:text-base" />
                </div>
                {draft.status === "ok" && <p className="rounded-[3px] bg-green-soft px-2.5 py-2 font-mono text-[11px] text-green">Every £ and date checked against computed figures.</p>}
                {draft.status === "rejected" && (
                  <div className="rounded-[3px] bg-alert-soft px-2.5 py-2 font-mono text-[11px] text-alert">
                    <p>Not matching a computed figure:</p>
                    <ul className="list-disc pl-5">{(draft.unmatched ?? []).map((u) => <li key={u.text}>{u.text}</li>)}</ul>
                  </div>
                )}
                {draft.status === "error" && <p className="text-sm text-alert">Draft failed: {draft.error}</p>}
                <button onClick={() => runDraft(text)} disabled={typing} className="btn-ghost">Re-check my edit</button>
              </div>
            )}
          </Section>
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="btn-ghost text-[12px]! md:hidden">
            {more ? "Hide the working" : "Show the working: chat, agent run, figures, scenarios"}
          </button>
          <div className={`min-w-0 ${later}`}><ActivityLog /></div>
        </div>

        <aside className="min-w-0 space-y-3">
          <div className="sticky top-4 space-y-3">
            <div className="hidden lg:block"><Section title="Sign-off" code="Z1">
              <div className="aprow pt-0">
                <span className="avatar" aria-hidden="true">SL</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">Steamline deal</div>
                  {email ? (
                    <button aria-haspopup="dialog" onClick={() => open({ title: "Steamline offer", sources: [{ file: email.file }] })} className="num text-left text-[11px] text-muted underline decoration-dotted underline-offset-2 hover:text-ink">{deal.offer.kg_per_month.toLocaleString("en-GB")} kg/month · reply by {fmtDate(deal.offer.reply_by)}</button>
                  ) : <div className="text-[11px] text-muted">Deal check · verdict B1</div>}
                </div>
                <span className={`pill ${decided.find((d) => d.item === "deal")?.action === "approve" && decided.find((d) => d.item === "deal")?.saved.startsWith("Saved") ? "ok" : "pending"}`}><span className="sr-only">Deal status: </span>{decided.find((d) => d.item === "deal")?.action ?? "pending"}</span>
              </div>
              <div className="mt-3 grid gap-2">
                <button disabled={busy || queued} onClick={() => queue("approve")} aria-label="Approve Steamline deal" className="btn-light primary-action">Approve</button>
                <button disabled={busy || queued} onClick={() => queue("edit")} aria-label="Edit Steamline deal" className="btn-ghost">Edit</button>
                <button disabled={busy || queued} onClick={() => queue("hold")} aria-label="Hold Steamline deal" className="btn-ghost">Hold</button>
              </div>
            </Section></div>
            <Section title="Just decided" code="Z2">
              <div aria-live="polite">{decided.length === 0 ? (
                <p className="rounded-md border border-dashed border-line px-3 py-2.5 font-mono text-[11px] text-muted">Nothing yet. Approve, edit or hold to log a decision.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {decided.map((d, i) => (
                    <li key={i} onAnimationEnd={() => d === fresh && setFresh(null)} className={`border-b border-line pb-2 ${d === fresh ? "feed-in" : ""}`}>
                      <span className="font-medium capitalize">{d.action}</span> {d.item} <span className="num text-muted">{d.at}</span>
                      <div className={`pill mt-1 whitespace-normal ${d.saved.startsWith("Saved") ? "ok" : "pending"}`}><span className="sr-only">Status: </span>{d.saved}</div>
                    </li>
                  ))}
                </ul>
              )}</div>
            </Section>
            <ActivityFeed />
          </div>
        </aside>
      </main>}

      {tab === "deal" && (
        <div className="on-dark fixed inset-x-0 bottom-0 z-[5] grid grid-cols-3 gap-2 border-t border-line px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          <button disabled={busy || queued} onClick={() => queue("approve")} aria-label="Approve Steamline deal" className="btn-light primary-action min-h-11">Approve</button>
          <button disabled={busy || queued} onClick={() => queue("edit")} aria-label="Edit Steamline deal" className="btn-ghost min-h-11">Edit</button>
          <button disabled={busy || queued} onClick={() => queue("hold")} aria-label="Hold Steamline deal" className="btn-ghost min-h-11">Hold</button>
        </div>
      )}

      <UndoToast />

      {drawer && (
        <SourceDrawer labelledBy="drawer-title" onClose={() => setDrawer(null)}>
            <div className="flex items-start justify-between gap-3 border-b border-[#333] pb-3">
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase text-[#777]">Source</div>
                <h3 id="drawer-title" className="card-title">{drawer.title}</h3>
                {drawer.display && <div className="num mt-1 text-[22px] tracking-[-0.5px]">{drawer.display}</div>}
              </div>
              <button onClick={() => setDrawer(null)} className="btn-ghost">Close</button>
            </div>
            {drawer.how && <p className="mt-4 rounded-[5px] border border-line bg-ground p-3 text-[13px] text-[#ccc] max-md:text-sm max-md:[overflow-wrap:anywhere]"><span className="font-medium text-ink">How: </span>{drawer.how}</p>}
            <ul className="mt-4 space-y-4">
              {drawer.sources.map((s, i) => (
                <li key={i} className="text-sm">
                  <a href={srcUrl(s)} target="_blank" rel="noreferrer" className="inline-block max-w-full break-all rounded-[3px] bg-[#242424] px-1.5 py-0.5 font-mono text-[11px] text-[#ccc] hover:bg-white hover:text-black">{s.file}</a>
                  <div className="mt-1 font-mono text-[11px] text-muted max-md:break-all">{where(s)}</div>
                  {s.excerpt && <pre className="mt-1.5 whitespace-pre-wrap max-md:[overflow-wrap:anywhere] rounded-[5px] border border-line bg-ground p-3 font-mono text-[11px] leading-relaxed text-[#ccc]">{s.excerpt}</pre>}
                </li>
              ))}
            </ul>
        </SourceDrawer>
      )}
    </div>
  );
}
