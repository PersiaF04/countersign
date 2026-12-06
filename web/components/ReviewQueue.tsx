"use client";

// The reviewer's home: every case across clients, held money first, each row one link.
import { useEffect, useState } from "react";
import { CASES, morphName, type Case, type CaseStatus } from "../lib/cases";
import { figureSource, spottedNotAsked, srcUrl } from "../lib/catches";
import { NOTIFY_EVENT, readEvents } from "../lib/notifications";
import { Cascade, CascadeItem, Tally } from "../lib/motion";
import { IS_SAMPLE_FIRM, SAMPLE_DATA_LABEL } from "../lib/firm";
import { gbp } from "../lib/scenario";
import { EmptyState } from "./States";

const DAY = 86_400_000;
// Every open row needs review, so a row only gets a status when it says more than that.
// heldByYou: this tab held the case (the engine sets on-hold for any alert, so status alone cannot say).
type Row = Case & { heldByYou?: boolean };
export function rowStatus(c: Row, now = new Date()): { tone: string; text: string } | null {
  const held = c.alerts.find((a) => a.payment_held);
  if (held) return { tone: "held", text: /bank details/i.test(held.title) ? "Bank details changed" : "Payment held" };
  if (c.heldByYou) return { tone: "held", text: "Payment held" };
  if (c.status === "decided") return { tone: "ok", text: "Decided" };
  if (!c.due) return null;
  const days = Math.round((Date.parse(c.due) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / DAY);
  if (days < 0) return { tone: "missing", text: "Overdue" };
  if (days > 3) return null;
  return { tone: "pending", text: days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days` };
}
const RANK: Record<CaseStatus, number> = { "on-hold": 0, "needs-review": 1, decided: 2 };
const rank = (c: Case) => RANK[c.status];
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const sortQueue = (cases: Case[]) =>
  [...cases].sort((a, b) => rank(a) - rank(b) || b.atRisk - a.atRisk || (a.due ?? "9").localeCompare(b.due ?? "9"));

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

export default function ReviewQueue({ cases: given = CASES, now }: { cases?: Case[]; now?: Date }) {
  const [cases, setCases] = useState<Row[]>(given);
  useEffect(() => {
    const sync = () => setCases(withSessionDecisions(given));
    sync();
    window.addEventListener(NOTIFY_EVENT, sync);
    return () => window.removeEventListener(NOTIFY_EVENT, sync);
  }, [given]);
  const rows = sortQueue(cases);
  const catches = spottedNotAsked(cases);
  const open = cases.filter((c) => c.status !== "decided");
  const atRisk = open.reduce((n, c) => n + c.atRisk, 0);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return (
    <section className="on-dark card min-w-0" aria-labelledby="queue-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="queue-title" className="card-title">Review queue</h1>
            {IS_SAMPLE_FIRM && <span className="pill pending">{SAMPLE_DATA_LABEL}</span>}
          </div>
          <p className="mt-1 text-caption text-muted">{today}</p>
        </div>
        {open.length > 0 && (
          <p className="text-caption text-muted">
            <span className="num">{open.length}</span> {open.length === 1 ? "case needs" : "cases need"} you
            {atRisk > 0 && <> · <Tally pence={atRisk} className="text-alert" /> at risk</>}
          </p>
        )}
      </div>
      {catches.length > 0 && (
        <section aria-labelledby="spotted-title" className="mb-3 border-b border-edge-1">
          <h2 id="spotted-title" className="text-caption font-medium text-alert">Spotted, not asked</h2>
          <ul>
            {catches.map(({ alert: a, case: c }) => {
              const k = `s-${c.id}-${a.id}`.replace(/[^\w-]/g, "_");
              const due = (a.due ?? a.deadline) as string | null | undefined;
              return (
                <li key={k} className="border-b border-edge-1 last:border-b-0">
                  <a href={`/cases/${c.id}#sec-A0`} className={`qrow ${a.severity === "red" || a.payment_held ? "held" : ""}`} aria-labelledby={k} aria-describedby={`${k}-meta`}>
                    <div className="min-w-0 flex-1 basis-full sm:basis-64">
                      <p className="text-caption text-muted">{c.client.name} asked: {c.title || c.ask.text}</p>
                      <p id={k} className="text-body font-medium">{a.title}</p>
                    </div>
                    <div className="flex w-full items-center gap-3 sm:w-auto sm:gap-4">
                      <dl id={`${k}-meta`} className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-caption">
                        <div className="flex items-baseline gap-1">
                          <dt className="text-muted">{a.amount?.label === "Amount" ? "Amount" : "At risk"}</dt>
                          <dd className={a.amount ? "num text-alert" : "text-muted"}>{a.amount ? gbp(a.amount.pence) : "Not computed"}</dd>
                        </div>
                        {due && (
                          <div className="flex items-baseline gap-1">
                            <dt className="text-muted">Due</dt>
                            <dd className="num">{fmtDate(due)}</dd>
                          </div>
                        )}
                        {a.rule && (
                          <div className="flex items-baseline gap-1">
                            <dt className="text-muted">Rule</dt>
                            <dd>{a.rule.name}</dd>
                          </div>
                        )}
                      </dl>
                      <svg aria-hidden="true" viewBox="0 0 16 16" className="ml-auto size-4 shrink-0 text-muted"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
                    </div>
                  </a>
                  {a.amount && figureSource(a.amount) && (
                    <p className="-mt-2 pb-2 text-caption text-muted">
                      Source <a href={srcUrl(figureSource(a.amount)!)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-mono underline underline-offset-4 hover:text-ink">{figureSource(a.amount)!.file.split("/").pop()}</a>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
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
      {rows.length > 0 && (
        <Cascade as="ul" aria-label="Cases">
          {rows.map((c) => {
            const st = rowStatus(c, now);
            return (
              <CascadeItem as="li" key={c.id} className="border-b border-edge-1 last:border-b-0">
                <a href={`/cases/${c.id}`} className={`qrow ${st?.tone === "held" ? "held" : ""}`} aria-labelledby={`q-${c.id}-who q-${c.id}`} aria-describedby={`q-${c.id}-meta`}>
                  <div className="min-w-0 flex-1 basis-full sm:basis-64">
                    <p id={`q-${c.id}-who`} className="text-caption text-muted">{c.client.name}</p>
                    <h2 id={`q-${c.id}`} className="text-body font-medium" style={{ viewTransitionName: morphName(c.id, "title") }}>{c.title || c.ask.text}</h2>
                    <p className="mt-1 text-caption text-muted">{c.verdict.headline}</p>
                  </div>
                  <div className="flex w-full items-center gap-3 sm:w-auto sm:gap-4">
                    <dl id={`q-${c.id}-meta`} className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-caption">
                      {st && (
                        <div className="flex items-baseline">
                          <dt className="sr-only">Status</dt>
                          <dd className={st.tone === "held" ? "font-medium text-alert" : `pill ${st.tone}`} style={{ viewTransitionName: morphName(c.id, "pill") }}>{st.text}</dd>
                        </div>
                      )}
                      {c.atRisk > 0 && (
                        <div className="flex items-baseline gap-1">
                          <dt className="text-muted">At risk</dt>
                          <dd className="num text-alert">{gbp(c.atRisk)}</dd>
                        </div>
                      )}
                      {c.due && (
                        <div className="flex items-baseline gap-1">
                          <dt className="text-muted">Due</dt>
                          <dd className="num">{fmtDate(c.due)}</dd>
                        </div>
                      )}
                    </dl>
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="ml-auto size-4 shrink-0 text-muted"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
                  </div>
                </a>
              </CascadeItem>
            );
          })}
        </Cascade>
      )}
    </section>
  );
}
