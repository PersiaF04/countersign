"use client";

// The reviewer's home: one row per case, split into what needs the reviewer and what only needs a signature.
import { useEffect, useState } from "react";
import { CASES, morphName, type Case, type CaseStatus } from "../lib/cases";
import { figureSource, srcUrl, spottedNotAsked, type EngineCatch } from "../lib/catches";
import { fetchEngineCatches } from "../lib/clientData";
import { catchesOf, deskRows, heldPence, isHeld, needsYou, nextStep, rowFigure, sortDesk, type DeskRow } from "../lib/desk";
import { NOTIFY_EVENT, readEvents } from "../lib/notifications";
import { Cascade, CascadeItem } from "../lib/motion";
import { gbp } from "../lib/scenario";
import { EmptyState } from "./States";

type Row = DeskRow;
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const HOW_KEY = "countersign.desk.how-it-works";
const STEPS = ["Clients ask on WhatsApp", "Countersign checks the books and drafts", "You countersign before anything is sent"];

// Shown until dismissed; rendered on the server so a first visit does not shift the queue.
function HowItWorks() {
  const [open, setOpen] = useState(true);
  useEffect(() => { try { setOpen(localStorage.getItem(HOW_KEY) !== "dismissed"); } catch {} }, []);
  if (!open) return null;
  return (
    <section aria-label="How it works" className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-card border border-edge-1 px-3 py-2">
      <ol className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-caption">
        <li className="font-medium">How it works:</li>
        {STEPS.map((s, i) => <li key={s} className="text-muted">{i > 0 && <span aria-hidden="true">→ </span>}{s}</li>)}
      </ol>
      <button type="button" className="btn-text" onClick={() => { try { localStorage.setItem(HOW_KEY, "dismissed"); } catch {} setOpen(false); }}>Got it</button>
    </section>
  );
}

function DeskRowItem({ c }: { c: Row }) {
  const k = `q-${c.id}`.replace(/[^\w-]/g, "_");
  const catches = catchesOf(c);
  const figure = rowFigure(c);
  const src = figure?.figure && figureSource(figure.figure);
  return (
    <CascadeItem as="li" className="border-b border-edge-1 last:border-b-0">
      <a href={`/cases/${c.id}`} className={`qrow ${isHeld(c) ? "held" : ""}`} aria-labelledby={`${k}-who ${k}`} aria-describedby={`${k}-meta`}>
        <div className="min-w-0 flex-1 basis-full sm:basis-64">
          <p id={`${k}-who`} className="text-caption text-muted">{c.client.name}{!c.ask.text && " · Spotted, not asked"}</p>
          <h3 id={k} className="text-body font-medium" style={{ viewTransitionName: morphName(c.id, "title") }}>{c.title || c.ask.text}</h3>
          <p className="mt-1 text-caption text-muted">{c.verdict.headline}</p>
          {catches.length > 0 && (
            <p className="mt-1 text-caption">
              <span className="font-medium">Also spotted: </span>
              {catches.map((a) => { const due = (a.due ?? a.deadline) as string | undefined; return `${a.title}${due ? `, due ${fmtDate(due)}` : ""}${a.payment_held ? " (payment held)" : ""}`; }).join("; ")}
            </p>
          )}
        </div>
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 sm:w-auto sm:flex-col sm:items-end">
          <dl id={`${k}-meta`} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-caption">
            {figure && <div><dt className="sr-only">Figure</dt><dd className={`num ${isHeld(c) ? "text-alert" : ""}`}>{figure.text}</dd></div>}
            {c.due && <div className="flex items-baseline gap-1"><dt className="text-muted">Due</dt><dd className="num">{fmtDate(c.due)}</dd></div>}
          </dl>
          <span className="ml-auto inline-flex items-center gap-1 text-caption font-medium sm:ml-0">
            {c.status === "decided" ? "Decided" : nextStep(c)}
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-muted"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </span>
        </div>
      </a>
      {src && (
        <p className="-mt-2 pb-2 text-caption text-muted">
          Source <a href={srcUrl(src)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-mono underline underline-offset-4 hover:text-ink">{src.file.split("/").pop()}</a>
        </p>
      )}
    </CascadeItem>
  );
}

function Group({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  const id = `g-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="mt-3 first:mt-0">
      <h2 id={id} className="text-caption font-medium">{title} <span className="num text-muted">{rows.length}</span></h2>
      <Cascade as="ul" aria-label={title}>{rows.map((c) => <DeskRowItem key={c.id} c={c} />)}</Cascade>
    </section>
  );
}

// This tab's decisions (newest first) override the engine status, so a decided case leaves the queue.
export function withSessionDecisions(cases: Case[]): Row[] {
  const status = new Map<string, CaseStatus>();
  const held = new Set<string>();
  for (const e of readEvents()) {
    if (e.kind !== "decision") continue;
    const id = e.item === "deal" ? "larkhall-deal-check" : e.item.startsWith("case:") ? e.item.slice(5)
      : cases.find((c) => c.alerts.some((a) => `alert:${a.id}` === e.item))?.id;
    const c = cases.find((x) => x.id === id);
    if (!c || status.has(c.id)) continue;
    // A failed request changes nothing; approving does not release a held payment.
    if (e.saved !== "failed" && e.action === "hold") held.add(c.id);
    status.set(c.id, e.saved === "failed" ? c.status : e.action === "hold" || c.alerts.some((a) => a.payment_held) ? "on-hold" : "decided");
  }
  return cases.map((c) => (status.has(c.id) ? { ...c, status: status.get(c.id)!, heldByYou: held.has(c.id) } : c));
}

export default function ReviewQueue({ cases: given = CASES }: { cases?: Case[] }) {
  const [cases, setCases] = useState<Row[]>(given);
  useEffect(() => {
    const sync = () => setCases(withSessionDecisions(given));
    sync();
    window.addEventListener(NOTIFY_EVENT, sync);
    return () => window.removeEventListener(NOTIFY_EVENT, sync);
  }, [given]);
  // Engine catches come from the signed-in route when it answers (#496); until then the bundled copy
  // stands in, like the bundled cases do. A failed load says so rather than reading as "nothing spotted".
  const [engine, setEngine] = useState<Record<string, EngineCatch[]>>();
  const [engineErr, setEngineErr] = useState(false);
  useEffect(() => {
    let on = true;
    fetchEngineCatches(cases.map((c) => c.client.id))
      .then((e) => { if (on) setEngine(Object.fromEntries(Object.entries(e).filter(([, v]) => Array.isArray(v)))); })
      .catch(() => { if (on) setEngineErr(true); });
    return () => { on = false; };
  }, [cases]);
  // deskRows' merge, fed the fetched catches: per case the unasked catches and the engine rank of the first.
  const ranked = spottedNotAsked(cases, engine);
  const rows = deskRows(cases, engine).map((c) => {
    const mine = ranked.flatMap((x, i) => (x.case.id === c.id ? [{ ...x, i }] : []));
    return { ...c, catches: mine.map((x) => x.alert), rank: mine[0]?.i };
  });
  const open = sortDesk(rows.filter((c) => c.status !== "decided"));
  const held = heldPence(open);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return (
    <section className="on-dark card min-w-0" aria-labelledby="queue-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 id="queue-title" className="card-title">Review queue</h1>
          <p className="mt-1 text-caption text-muted">Client questions, checked against the books and waiting for your sign-off · {today}</p>
        </div>
        {held > 0 && <p className="text-caption"><span className="num text-alert">{gbp(held)}</span> on hold</p>}
      </div>
      {engineErr && <p role="alert" className="mb-3 text-caption text-alert">The engine's latest catches could not be loaded — the bundled copy is shown, which may be older.</p>}
      <HowItWorks />
      {cases.length === 0 && (
        <EmptyState id="queue-empty" title="No cases to review yet" action={{ label: "Connect a client folder", href: "/upload" }}
          line="Each client question lands here once its checks have run, held money first." />
      )}
      {cases.length > 0 && open.length === 0 && (
        <p className="flex flex-wrap items-center gap-x-3 py-3 text-body text-muted">
          No open cases.
          <a href="/clients" className="inline-flex min-h-11 items-center text-ink underline underline-offset-4">See all clients</a>
        </p>
      )}
      <Group title="Needs you" rows={open.filter(needsYou)} />
      <Group title="Ready to countersign" rows={open.filter((c) => !needsYou(c))} />
      <Group title="Decided" rows={cases.filter((c) => c.status === "decided")} />
    </section>
  );
}
