"use client";
// Payment-run check (#344): reads <client>/payment_run.json (engine/CONTRACT.md) and shows each line as pass, hold or check.
// "Check this run" posts the bank upload to POST /api/payment-runs (#461) and renders the result in place.
import { useEffect, useRef, useState } from "react";

import { FIRM_DIR, IS_SAMPLE_FIRM } from "../lib/firm";
import { isXeroSource, type PaymentRun, type RunSource } from "../lib/paymentRuns";
import { sourceUrl } from "../lib/sourceLink";
import { CardSkeleton } from "./States";

export type Run = PaymentRun;
type Src = RunSource;

const REPO = `https://github.com/PersiaF04/countersign/blob/main/${FIRM_DIR.join("/")}/`;
// Run-file sources are firm-relative; Xero sources link to the record; the rest are pack files.
const href = (s: Src) => isXeroSource(s) ? s.url : s.root !== "firm" ? sourceUrl(s) ?? undefined
  : IS_SAMPLE_FIRM && s.file.includes("/") ? REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : "") : undefined;
const where = (s: Src) => isXeroSource(s) ? (s.row ?? "record") : s.row ? `row ${s.row}` : s.page ? `p. ${s.page}` : s.line ? `line ${s.line}` : "";
const label = (s: Src) => isXeroSource(s) ? `xero ${s.id} ${where(s)}`.trim() : `${s.file.split("/").pop()} ${where(s)}`.trim();
const title = (s: Src) => isXeroSource(s) ? `Xero ${s.id}` : s.file;
// An uploaded run's sources name a deleted temp file: no link, the excerpt stands in for it (Devin Review, #493).
const tip = (s: Src) => [title(s), s.excerpt].filter(Boolean).join(" — ");
const REF_CLS = "mr-2 inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap align-bottom text-caption text-muted";
function Ref({ s }: { s: Src }) {
  const h = href(s);
  return h ? <a href={h} title={tip(s)} className={`${REF_CLS} ${link}`}>{label(s)}</a> : <span title={tip(s)} className={REF_CLS}>{label(s)}</span>;
}
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const link = "underline decoration-line underline-offset-4 hover:decoration-ink";
const STATUS = { hold: ["Hold", "text-alert"], check: ["Check", "text-amber"], pass: ["Pass", "text-muted"] } as const;

export function summaryLine({ summary: s, run }: Run): string {
  if (s.hold) return `${s.hold} of ${run.lines} held — ${s.held_display}${s.check ? ` · ${s.check} to check` : ""}`;
  return s.check ? `${s.check} of ${run.lines} to check` : `All ${run.lines} lines pass`;
}
export const fileCount = (r: Run) => new Set(r.lines.flatMap((l) => [l.source, ...l.reasons.flatMap((x) => x.sources)]).map((s) => isXeroSource(s) ? s.url : s.file)).size;

function Check({ client, clients, checked }: { client: string; clients: { id: string; name: string }[]; checked: (r: Run & { heldCsv?: string }) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [who, setWho] = useState(client);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  async function send(file: File | undefined) {
    if (!file || busy) return;
    setBusy(file.name); setErr("");
    const form = new FormData();
    form.append("file", file);
    form.append("client", who);
    try {
      const r = await fetch("/api/payment-runs", { method: "POST", body: form });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErr(j?.error ?? `Check failed (${r.status}): nothing was stored`); return; }
      checked(j);
    } catch { setErr("Check failed: the request could not be sent"); }
    finally { setBusy(""); }
  }
  return (
    <section aria-labelledby="check-run" className="on-dark card flex flex-col gap-2 border-dashed"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void send(e.dataTransfer.files[0]); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="check-run" className="card-title">This week&apos;s supplier payments</h2>
        <label className="text-caption text-muted">for{" "}
          <select aria-label="Client to check this run for" value={who} onChange={(e) => setWho(e.target.value)}
            className="ml-1 rounded border border-line bg-transparent px-1 py-0.5 text-ink">
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            {!clients.some((c) => c.id === who) && <option value={who}>{who}</option>}
          </select>
        </label>
        <button type="button" className="btn-light min-h-11!" disabled={!!busy} onClick={() => input.current?.click()}>{busy ? `Checking ${busy}` : "Check this run"}</button>
        <input ref={input} type="file" accept=".csv,.txt" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void send(e.target.files?.[0])} />
      </div>
      <p className="text-body text-muted">Drop or choose the bank upload file (.csv or BACS Standard 18). Each line comes back pass, hold or check, with the reason and its source. The file is checked, never stored or sent.</p>
      {err && <p role="alert" className="text-body text-alert">{err}</p>}
    </section>
  );
}

export default function PaymentRun({ client, clients = [], url }: { client: string; clients?: { id: string; name: string }[]; url?: string }) {
  const [run, setRun] = useState<Run | null>(null);
  const [held, setHeld] = useState<string>();
  const [state, setState] = useState<"loading" | "absent" | "error" | "ok">(url ? "loading" : "absent");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!url) return;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) { await r.body?.cancel(); return Promise.reject(r.status); }
        return r.json();
      })
      .then((j: Run & { heldCsv?: string }) => { const { heldCsv, ...run } = j; setRun(run); setState("ok"); if (heldCsv) setHeld(`data:text/csv;charset=utf-8,${encodeURIComponent(heldCsv)}`); })
      .catch((e) => setState(e === 404 ? "absent" : "error"));
  }, [url, tries]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Check client={client} clients={clients} checked={(j) => {
        const { heldCsv, ...run } = j;
        setRun(run);
        setState("ok");
        if (heldCsv) setHeld(`data:text/csv;charset=utf-8,${encodeURIComponent(heldCsv)}`);
      }} />
      {state === "loading" && <div role="status" aria-label="Loading the payment run"><CardSkeleton lines={4} /></div>}
      {state === "absent" && (
        <section aria-labelledby="run-empty" className="on-dark card">
          <h2 id="run-empty" className="card-title">No run yet</h2>
          <p className="mt-2 text-body text-muted">Check this run: each supplier payment shows here as pass, hold or check before it goes to the bank.</p>
        </section>
      )}
      {state === "error" && (
        <section role="alert" className="on-dark card">
          <h2 className="card-title text-alert">Couldn&apos;t load the payment run</h2>
          <p className="mt-2 text-body text-muted">Nothing was changed. Retry, or rerun the engine.</p>
          <button type="button" className="btn-ghost mt-3 min-h-11!" onClick={() => { setState("loading"); setTries((t) => t + 1); }}>Retry</button>
        </section>
      )}
      {state === "ok" && run && (
        <section aria-labelledby="run-summary" className="on-dark card min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
            <div className="min-w-0">
              <h2 id="run-summary" className="card-title">{summaryLine(run)}</h2>
              <p className="mt-1 text-caption text-muted">
                {run.name} · run of {fmtDate(run.date)} · built from {fileCount(run)} files · {(() => { const h = href(run.lines[0]?.source ?? { file: run.run.file, root: "firm" }); const n = run.run.file.split("/").pop(); return h ? <a className={`inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap align-bottom ${link}`} title={run.run.file} href={h}>{n}</a> : <span title={run.run.file}>{n}</span>; })()}
              </p>
            </div>
            {held && run.summary.hold > 0 && <a href={held} download="payment_run_held.csv" className="btn-ghost min-h-11!">Download held lines (CSV)</a>}
          </div>
          <ul aria-label="Payment lines">
            {run.lines.map((l) => {
              const [word, tone] = STATUS[l.status];
              return (
                <li key={l.n} data-status={l.status} className={`grid gap-x-4 gap-y-1 border-b border-l-2 border-b-line py-3 pl-3 last:border-b-0 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] ${l.status === "hold" ? "border-l-alert" : "border-l-transparent"}`}>
                  <div className="min-w-0">
                    <p className="text-body font-medium text-ink">{l.payee}</p>
                    <p className="font-mono text-caption text-muted">{l.account} · {l.reference}</p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    {l.reasons.map((r) => (
                      <p key={r.code} className="text-body text-ink">{r.text}{" "}
                        {r.sources.map((s, i) => <Ref key={i} s={s} />)}
                      </p>
                    ))}
                  </div>
                  <div className="flex items-baseline gap-3 md:flex-col md:items-end md:gap-1 max-md:row-start-2 max-md:justify-between">
                    {href(l.source)
                      ? <a href={href(l.source)} title={`From ${tip(l.source)}`} className={`text-body tabular-nums text-ink ${link}`}>{l.display}</a>
                      : <span title={`From ${tip(l.source)}`} className="text-body tabular-nums text-ink">{l.display}</span>}
                    <span className={`text-caption font-medium ${tone}`}>{word}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
