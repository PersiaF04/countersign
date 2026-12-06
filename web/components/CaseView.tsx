"use client";

// One case, any kind: alerts (money first), question and verdict, key figures, the case's modules, evidence (collapsed),
// draft reply, sign-off. Names and figures come from the Case (lib/cases.ts); deal-only panels read case.raw.
import { useEffect, useRef, useState } from "react";
import { Drawer as Sheet } from "vaul";

import { STATUS_PILL, morphName, receiptsUrl, type Case } from "../lib/cases";
import { gbp as money } from "../lib/scenario";
import type { Alert, Deal, Figure, Source } from "../lib/deal";
import VoiceAsk from "./VoiceAsk";
import ReceiptsTab from "./ReceiptsTab";
import AgentRun from "./AgentRun";
import Button from "./Button";
import MobileMore from "./MobileMore";
import SourceDrawer from "./SourceDrawer";
import { Cascade, CascadeItem, Reveal, Tally } from "../lib/motion";
import ExportNote from "./ExportNote";
import CashChart from "./CashChart";
import SourcePeek from "./SourcePeek";
import UndoToast from "./UndoToast";
import { queueWithUndo, showToast } from "../lib/toast";
import { typeOn } from "../lib/typeOn";
import type { Unmatched } from "../lib/figureCheck";
import { record } from "../lib/notifications";
import { resultLine } from "../lib/signedOn";
import { FIRM, IS_SAMPLE_FIRM, REVIEWER, SAMPLE_DATA_LABEL, firm } from "../lib/firm";
import { evidenceChips } from "../lib/evidence";
import { sourceUrl } from "../lib/sourceLink";

type Draft = { status: string; draft?: string; unmatched?: Unmatched[]; replayed?: boolean; replay_reason?: string; source?: string; error?: string };
type Decided = { item: string; action: string; at: string; saved: string; result?: string };
type Drawer = { title: string; sources: Source[]; how?: string; display?: string };
type CisRow = { invoice: string; gross: number; labour: number; net_paid: number; cis_taken: number; rate: number; over: number; sources: Source[] };

const srcUrl = (s: Source) => sourceUrl(s) ?? undefined; // no href (plain text) for a source from another pack
const where = (s: Source) =>
  [s.row && `row ${s.row}`, s.page && `page ${s.page}`, s.line && `line ${s.line}`, s.message_id && `message ${s.message_id}`, s.attachment && `attachment ${s.attachment}`, s.cell && `cell ${s.cell}`]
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
const STOP = new Set(["about", "after", "before", "client", "could", "details", "email", "from", "have", "into", "money", "more", "other", "paid", "payment", "that", "their", "them", "this", "under", "what", "when", "with", "your"]);
const words = (s: string) => (s.toLowerCase().match(/[a-z]{4,}|£[\d,]+|\b(?:cis|vat|tax)\b/g) ?? []).filter((w) => !STOP.has(w));
const isUnasked = (a: Alert, c: Case) => !c.question?.text || !words(`${a.title} ${a.amount?.display ?? ""}`).some((w) => new Set(words(c.question!.text)).has(w));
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
      className="group relative flex min-w-0 flex-col justify-between gap-2 rounded-card border border-line bg-ground p-3 text-left transition-colors duration-150 hover:border-[#555]"
    >
      <span className="break-words text-caption leading-snug text-muted"><Prose t={f.label} /></span>
      <span className={`num text-title tracking-[-0.5px] ${f.pence < 0 ? "text-alert" : "text-ink"}`}>{f.display}</span>
    </button>
  );
}

export default function CaseView({ c }: { c: Case }) {
  const deal = c.kind === "deal-check" ? (c.raw as Deal) : null;
  const receipts = receiptsUrl(c.client.id);
  const cis = c.modules.cis ? ((c.raw as { cis?: CisRow[] }).cis ?? []) : [];
  const item = deal ? "deal" : `case:${c.id}`;
  const first = c.client.contact.split(" ")[0];
  const kind = KIND[c.kind] ?? c.kind.replace(/-/g, " ");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [roast, setRoast] = useState<number | null>(null);
  const [decided, setDecided] = useState<Decided[]>([]);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Decided | null>(null);
  const [days, setDays] = useState(60);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftCatch, setDraftCatch] = useState<Alert | null>(null);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [tab, setTab] = useState<"deal" | "receipts">("deal");
  const [editing, setEditing] = useState(false);
  const pin = useRef<HTMLDivElement>(null);
  const split = !(tab === "receipts" && receipts);

  // The sign-off panel sticks exactly where it first renders, so it never slides while the page scrolls.
  useEffect(() => {
    const el = pin.current;
    if (!el) return;
    const place = () => {
      el.style.position = "static";
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.position = "";
      el.style.top = `${top}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [split]);

  // Workspace sidebar links: "#receipts" opens the Receipts tab, "#sec-XX" returns to the case.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (h === "#receipts" && receipts) setTab("receipts");
      else if (h.startsWith("#sec-")) {
        setTab("deal");
        setTimeout(() => scrollTo(h.slice(1)), 0);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  async function runDraft(edited?: string, catchAlert: Alert | null = draftCatch) {
    setDraft({ status: "working" });
    try {
      const r = await fetch("/api/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(edited !== undefined && { draft: edited }),
          ...(catchAlert && { case_id: c.id, alert_id: catchAlert.id }),
        }),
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
    let result = action === "approve" ? resultLine({ by: REVIEWER, persisted: false, error: "request failed" }) : undefined;
    // Logged before the request so the queue still sees case decisions and payment holds (catch messages don't close the case).
    const tracksQueue = !it.startsWith("alert:") || action === "hold";
    if (tracksQueue) record({ kind: "decision", item: it, action, saved: "sent", at: new Date().toISOString() });
    const draftItem = draftCatch ? `alert:${draftCatch.id}` : item;
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          item: it, action, by: REVIEWER, at: new Date().toISOString(), case_id: c.id, client_id: c.client.id,
          ...((action === "approve" || action === "edit") && it === draftItem && text.trim() && draft?.status === "ok" && text === draft.draft && { text }),
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      id = j.persisted ? j.id ?? null : null;
      saved = j.persisted ? `Saved via ${j.via}` : j.error ? `Not saved: ${j.error}` : "Not saved: no decision store connected, shown here only";
      if (result) result = resultLine({ by: REVIEWER, signed_on: j.decision?.signed_on, persisted: Boolean(j.persisted), via: j.via, error: j.error ?? j.reason });
    } catch {
      if (tracksQueue) record({ kind: "decision", item: it, action, saved: "failed", at: new Date().toISOString() });
    }
    const row = { item: it, action, at: new Date().toLocaleTimeString("en-GB"), saved, result };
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
    const done = () => { setQueued(false); setActing(null); requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); }); };
    setQueued(true);
    setActing(`${it}:${action}`);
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
  const answered = Boolean(mine);
  const spotted = c.alerts.filter((a) => isUnasked(a, c));
  const askedAlerts = c.alerts.filter((a) => !isUnasked(a, c));
  const pill = STATUS_PILL[c.status];
  // Only a checked draft goes out on approve (n8n gateDecision); without one, approving just saves.
  const sends = firm.channels.length > 0 && !draftCatch && draft?.status === "ok" && Boolean(text.trim()) && text === draft.draft;
  const LABEL: Record<string, string> = { approve: sends ? `Countersign and send to ${first}` : "Countersign and save", edit: "Edit", hold: "Hold payment" };
  // Approve signs the drafted reply; a case the engine drafts nothing for has nothing to countersign.
  const unsigned = !deal && (!draft || draftCatch) ? "No drafted reply to countersign: the engine builds none for this case" : undefined;
  const lead = !unsigned && !(answered && spotted.length > 0);
  const actions = ["approve", "edit", ...(c.alerts.some((a) => a.payment_held) ? ["hold"] : [])];
  const chips = evidenceChips(c);
  const rest = chips.slice(4);
  const chip = (key: string, label: string, d: Drawer, title?: string) => (
    <li key={key} className="min-w-0"><button type="button" aria-haspopup="dialog" title={title} onClick={() => open(d)} className="pill max-w-full hover:border-edge-3 hover:text-ink"><span className="truncate">{label}</span></button></li>
  );
  const evidence = (
    <ul aria-label="Evidence for this sign-off" className="flex flex-wrap gap-2">
      {chips.slice(0, 4).map((x) => chip(x.file, `${x.kind} · ${x.name}`, { title: `${x.kind} · ${x.name}`, sources: x.sources }, x.file))}
      {rest.length > 0 && chip("more", `${rest.length} more`, { title: `${rest.length} more files`, sources: rest.flatMap((x) => x.sources) })}
    </ul>
  );
  // With a draft to edit, Edit opens it in a bottom sheet; approving there signs the checked edit.
  const edit = () => { setDraftCatch(null); setEditing(true); if (!draft || draftCatch) runDraft(undefined, null); };
  const draftForCatch = (a: Alert) => { setDraftCatch(a); setEditing(true); runDraft(undefined, a); };
  const wait = busy || queued ? "Undo or wait for your last decision to save" : undefined;
  const signOff = (bar = false) => actions.map((a) => (
    <Button key={a} kind={a === "approve" ? (lead ? "primary" : "secondary") : a === "edit" ? "secondary" : "tertiary"} busy={acting === `${item}:${a}`} reason={wait ?? (a === "approve" ? unsigned : undefined)}
      onClick={() => (a === "edit" && deal ? edit() : queue(a))} aria-haspopup={a === "edit" && deal ? "dialog" : undefined} aria-label={`${LABEL[a]}: ${kind.toLowerCase()} for ${c.client.name}`}
      className={`${a === "approve" && lead ? "primary-action" : ""} ${bar ? `${a === "approve" ? "flex-1" : "px-3!"} max-[379px]:px-2! max-[379px]:text-caption!` : ""}`}>{bar && a === "approve" ? LABEL[a].replace(/ to \S+$/, "") : LABEL[a]}</Button>
  ));

  const editor = (
    <>
      {!deal && !draft && !draftCatch ? (
        <p className="text-body text-muted">No drafted reply: the engine builds none for this case.</p>
      ) : !draft ? (
        <button onClick={() => runDraft(undefined, null)} className="btn-ghost">Draft reply</button>
      ) : draft.status === "working" ? (
        <p className="text-muted">Drafting and checking…</p>
      ) : (
        <div className="space-y-3">
          {draft.replayed && (
            <p className="text-caption text-muted">
              Replayed draft{draft.replay_reason ? ` (${draft.replay_reason})` : ""}: {draft.source === "catch-template" ? "built from engine catch figures." : "no model key configured."}
            </p>
          )}
          <div className="rounded-card border border-line bg-ground p-3 text-ink">
            <p className="mb-2 text-caption text-muted">Draft · editable</p>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label={`Draft reply to ${first}`} readOnly={typing}
              className="block w-full resize-y bg-transparent text-body leading-relaxed text-ink outline-none max-md:text-body-lg" />
          </div>
          {draft.status === "ok" && <p className="rounded-pill bg-green-soft px-3 py-2 text-caption text-green">Every £ and date checked against computed figures.</p>}
          {draft.status === "rejected" && (
            <div className="rounded-pill bg-alert-soft px-3 py-2 text-caption text-alert">
              <p>Not matching a computed figure:</p>
              <ul className="list-disc pl-5">{(draft.unmatched ?? []).map((u) => <li key={u.text} className="num">{u.text}</li>)}</ul>
            </div>
          )}
          {draft.status === "error" && <p className="text-body text-alert">Draft failed: {draft.error}</p>}
          <Button reason={typing ? "Wait for the draft to finish" : undefined} onClick={() => runDraft(text)}>Re-check my edit</Button>
        </div>
      )}
    </>
  );
  return (
    <div className="min-h-screen pb-24 lg:pb-0 max-md:[&_a.pill]:min-h-11! max-md:[&_button.pill]:min-h-11! max-md:[&_a.pill]:px-3! max-md:[&_button.pill]:px-3! max-md:[&_form_input]:min-h-11!">
      {deal?.fixture && (
        <div className="bg-ink px-6 py-2 text-center text-body text-paper">Sample data: engine output pending</div>
      )}
      <div className={split ? "mx-auto max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_288px] lg:gap-x-3 lg:px-6" : ""}>
      <header className={`mx-auto max-w-6xl px-4 pt-4 sm:px-6 ${split ? "lg:col-start-1 lg:w-full lg:px-0" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4 max-md:gap-2 max-md:pb-2">
          <div className="min-w-0">
            <p className="mb-2 text-caption text-muted">{FIRM} · {tab === "deal" ? kind : "Receipts"} · {c.client.name}{IS_SAMPLE_FIRM ? ` · ${SAMPLE_DATA_LABEL}` : ""}</p>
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
          <div className="flex flex-col items-start gap-3 md:items-end max-md:w-full max-md:flex-row max-md:items-center max-md:justify-between lg:w-full lg:flex-row lg:items-center lg:justify-between">
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 text-caption max-md:flex max-md:flex-wrap">
            <dt className="text-muted">Prepared for</dt><dd className="font-medium">{c.client.contact}</dd>
            <dt className="text-muted">Reviewer</dt><dd className="font-medium">{REVIEWER}</dd>
            {c.due && <><dt className="text-muted">Reply by</dt><dd className="num font-medium">{fmtDate(c.due)}</dd></>}
          </dl>
          {deal && tab === "deal" && <ExportNote deal={deal} decided={decided} />}
          </div>
        </div>
        {(deal || receipts) && <nav aria-label="Case views" className="mt-3 flex gap-6 border-b border-line">
          {(receipts ? ["deal", "receipts"] as const : ["deal"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}
              className={`-mb-px border-b-2 py-2 text-body font-medium max-md:min-h-11 max-md:text-body transition-colors duration-150 ${tab === t ? "border-amber text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "deal" ? kind : "Receipts"}
            </button>
          ))}
          <a href={`/client/${c.client.id}`} className="self-center py-2 text-body font-medium text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline max-md:min-h-11 max-md:content-center">{first}&apos;s view</a>
        </nav>}
      </header>

      {tab === "receipts" && receipts ? <ReceiptsTab open={open} url={receipts} /> : <Cascade as="main" className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-4 sm:px-6 lg:contents">
        <div className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:py-4">
          {[
            { items: spotted, isSpotted: true, label: "Spotted for you", sub: spotted.some((a) => a.payment_held) ? "Stop: payment held" : `${spotted.length} unasked ${spotted.length === 1 ? "catch" : "catches"}` },
            { items: askedAlerts, isSpotted: false, label: askedAlerts.length > 1 ? `Stop: ${askedAlerts.length} checks before replying` : askedAlerts[0]?.payment_held ? "Stop: payment held" : "Stop: check before replying" },
          ].filter((g) => g.items.length > 0).map((g, gi) => (
            <div key={g.isSpotted ? "spotted" : "asked"} id={gi === 0 ? "sec-A0" : undefined} className="rise-in scroll-mt-16 overflow-hidden rounded-card border border-alert bg-alert-soft">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-alert-strong px-4 py-2 text-caption font-bold uppercase tracking-[0.08em] text-white">
                {g.isSpotted ? <h2>{g.label}</h2> : <span>{g.label}</span>}
                {g.sub && <span className="font-normal normal-case tracking-normal opacity-90">{g.sub}</span>}
              </div>
              {g.items.map((a, i) => (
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
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      {g.isSpotted && (
                        <Button kind={answered && i === 0 ? "primary" : "secondary"} reason={wait} onClick={() => draftForCatch(a)} aria-haspopup="dialog"
                          className={answered && i === 0 ? "primary-action" : ""}>Draft a message to the client</Button>
                      )}
                      {a.payment_held ? <Button kind="danger" busy={acting === `alert:${a.id}:hold`} reason={wait} onClick={() => queue("hold", `alert:${a.id}`)} aria-label={`Keep payment held: ${[a.invoice, a.amount?.display].filter(Boolean).join(" — ")}`}>Keep payment held</Button> : null}
                    </div>
                  </div>
                </section>
              ))}
            </div>
          ))}

          <Section title={`What ${first} asked`} code="R1">
            <div className="flex flex-wrap items-start gap-3">
              <div className="max-w-md rounded-card rounded-tl-pill bg-[#1d2a20] px-4 py-3">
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
                <a href={srcUrl(email)} target="_blank" rel="noreferrer"
                  className="flex min-w-0 max-w-full items-center gap-2 rounded-pill bg-ground px-2 py-2 max-md:min-h-11 font-mono text-caption text-muted hover:bg-paper hover:text-ink">
                  <span className="rounded-pill bg-[#f1f1f1] px-2 py-px text-caption text-black">EML</span>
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
              <div className="rounded-card border border-line bg-ground px-3 pb-2 pt-3">
                <CashChart deal={deal} days={days} roast={curLoss} dip={dip?.pence} />
              </div>
              {losses.length > 0 && (
                <div className="mt-4 space-y-3 rounded-card border border-line bg-ground p-4 text-body">
                  <div className="text-caption uppercase text-muted">What if · from the engine&apos;s scenario table</div>
                  <label className="flex items-center gap-4">
                    Roast loss
                    <input type="range" min={0} max={losses.length - 1} step={1} value={Math.max(0, losses.indexOf(curLoss))}
                      aria-valuetext={`${Math.round(curLoss * 100)}%`} onChange={(e) => setRoast(losses[Number(e.target.value)])} className="flex-1 accent-green max-md:h-11" />
                    <span className="num w-10 font-semibold">{Math.round(curLoss * 100)}%</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    Paid in
                    <span className="seg">
                      {[30, 60, 90].map((d) => (
                        <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
                          className="num">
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
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-button border border-line bg-ground px-4 text-caption font-medium text-ink transition-colors duration-150 hover:border-[#555] [&::-webkit-details-marker]:hidden">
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
          {tab === "deal" && <div className="lg:hidden"><p className="mb-2 text-caption text-muted">Signing off on</p>{evidence}</div>}
        </div>

        <aside className="min-w-0 space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-4">
          <div ref={pin} className="space-y-3 lg:sticky lg:top-4">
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
              <div className="mt-3">{evidence}</div>
              <div className="mt-3 grid gap-2">{signOff()}</div>
              {unsigned && <p className="mt-2 text-caption text-muted">{unsigned}.</p>}
              {mine?.result && <p className="mt-2 text-caption text-muted">{mine.result}</p>}
            </Section></div>
            <div aria-live="polite">{decided.length > 0 && <Section title="Just decided" code="Z2">
                <ul className="space-y-2 text-caption">
                  {decided.map((d, i) => (
                    <li key={i} onAnimationEnd={() => d === fresh && setFresh(null)} className={`border-b border-line pb-2 ${d === fresh ? "feed-in" : ""}`}>
                      <span className="font-medium capitalize">{d.action}</span> {d.item} <span className="num text-muted">{d.at}</span>
                      <div className={`pill mt-1 whitespace-normal ${d.saved.startsWith("Saved") ? "ok" : "pending"}`}><span className="sr-only">Status: </span>{d.result ?? d.saved}</div>
                    </li>
                  ))}
                </ul>
            </Section>}</div>
          </div>
        </aside>
      </Cascade>}
      </div>

      {tab === "deal" && (
        <div className="signoff-bar on-dark fixed inset-x-0 bottom-0 z-[5] flex gap-2 border-t border-line px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          {signOff(true)}
        </div>
      )}

      <UndoToast />

      <Sheet.Root open={editing} onOpenChange={setEditing} repositionInputs={false} autoFocus>
        <Sheet.Portal>
          <Sheet.Overlay className="fixed inset-0 z-30 bg-black/45" />
          <Sheet.Content aria-describedby={undefined} className="on-dark fixed inset-x-0 bottom-0 z-30 mx-auto flex max-h-[90dvh] max-w-[640px] flex-col rounded-t-card border border-edge-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none">
            <div aria-hidden="true" className="mx-auto my-3 h-1 w-10 shrink-0 rounded-pill bg-edge-3" />
            <div className="mb-3 flex items-center justify-between gap-3">
              <Sheet.Title className="card-title">{draftCatch ? `Draft to ${first}` : `Edit reply to ${first}`}</Sheet.Title>
              <Sheet.Close className="btn-text">Close</Sheet.Close>
            </div>
            {draftCatch && <p className="mb-2 text-caption text-muted">Spotted: {draftCatch.title}</p>}
            <div className="min-h-0 overflow-y-auto">{editor}</div>
            <button disabled={busy || queued || draft?.status !== "ok" || !text.trim() || text !== draft.draft} onClick={() => { setEditing(false); queue("edit", draftCatch ? `alert:${draftCatch.id}` : item); }}
              className="btn-light primary-action mt-3 w-full">Approve this reply</button>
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
              <button onClick={() => setDrawer(null)} className="btn-text">Close</button>
            </div>
            {drawer.how && <p className="mt-4 rounded-card border border-line bg-ground p-3 text-body text-muted max-md:text-body max-md:[overflow-wrap:anywhere]"><span className="font-medium text-ink">How: </span>{drawer.how}</p>}
            <ul className="mt-4 space-y-4">
              {drawer.sources.map((s, i) => (
                <li key={i} className="text-body">
                  <a href={srcUrl(s)} target="_blank" rel="noreferrer" className="inline-block max-w-full break-all rounded-pill bg-[#242424] px-2 py-1 font-mono text-caption text-muted hover:bg-white hover:text-black">{s.file}</a>
                  <div className="mt-1 font-mono text-caption text-muted max-md:break-all">{where(s)}</div>
                  {s.excerpt && <pre className="mt-2 whitespace-pre-wrap max-md:[overflow-wrap:anywhere] rounded-card border border-line bg-ground p-3 font-mono text-caption leading-relaxed text-muted">{s.excerpt}</pre>}
                </li>
              ))}
            </ul>
        </SourceDrawer>
      )}
    </div>
  );
}
