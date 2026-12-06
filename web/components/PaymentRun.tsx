"use client";
// Payment-run check (#344): reads <client>/payment_run.json (engine/CONTRACT.md) and shows each line as pass, hold or check.
import { useEffect, useRef, useState } from "react";

import { FIRM_DIR, IS_SAMPLE_FIRM } from "../lib/firm";
import { sourceUrl } from "../lib/sourceLink";
import { CardSkeleton } from "./States";

type Src = { file: string; row?: number; line?: number; page?: number; message_id?: string; root?: "firm" };
type Line = { n: number; payee: string; account: string; display: string; reference: string; source: Src; status: "pass" | "hold" | "check"; reasons: { code: string; text: string; sources: Src[] }[] };
export type Run = { client: string; name: string; date: string; run: { file: string; lines: number }; summary: { pass: number; hold: number; check: number; held_display: string }; lines: Line[] };

const FIRM_PATH = FIRM_DIR.join("/");
const REPO = `https://github.com/PersiaF04/countersign/blob/main/${FIRM_PATH}/`;
// Run-file sources are firm-relative; the rest are pack files.
const href = (s: Src) => s.root !== "firm" ? sourceUrl(s) ?? undefined
  : IS_SAMPLE_FIRM && s.file.includes("/") ? REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : "") : undefined;
const where = (s: Src) => s.row ? `row ${s.row}` : s.page ? `p. ${s.page}` : s.line ? `line ${s.line}` : "";
const label = (s: Src) => `${s.file.split("/").pop()} ${where(s)}`.trim();
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const link = "underline decoration-line underline-offset-4 hover:decoration-ink";
const STATUS = { hold: ["Hold", "text-alert"], check: ["Check", "text-amber"], pass: ["Pass", "text-muted"] } as const;

export function summaryLine({ summary: s, run }: Run): string {
  if (s.hold) return `${s.hold} of ${run.lines} held — ${s.held_display}${s.check ? ` · ${s.check} to check` : ""}`;
  return s.check ? `${s.check} of ${run.lines} to check` : `All ${run.lines} lines pass`;
}
export const fileCount = (r: Run) => new Set(r.lines.flatMap((l) => [l.source, ...l.reasons.flatMap((x) => x.sources)]).map((s) => s.file)).size;

function Check({ client, has }: { client: string; has: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState("");
  const cmd = `python -m engine payments --client ${FIRM_PATH}/clients/${client} --run <file> --out web/public/data`;
  return (
    <section aria-labelledby="check-run" className="on-dark card flex flex-col gap-2 border-dashed"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setPicked(e.dataTransfer.files[0]?.name ?? ""); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="check-run" className="card-title">This week&apos;s supplier payments</h2>
        <button type="button" className="btn-light min-h-11!" onClick={() => input.current?.click()}>Check this run</button>
        <input ref={input} type="file" accept=".csv,.txt" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => setPicked(e.target.files?.[0]?.name ?? "")} />
      </div>
      <p className="text-body text-muted">Drop or choose the bank upload file (.csv or BACS Standard 18). Each line comes back pass, hold or check, with the reason and its source.</p>
      <p role="status" className={picked ? "text-body text-ink" : "text-caption text-muted"}>
        {picked ? <>Not checked: {picked}. Checking in the browser isn&apos;t built yet and the file isn&apos;t stored. From the repo root, run the engine with its path as &lt;file&gt;, then rebuild the app:</> : "Phase 1: files are checked by the engine, not in the browser:"}
      </p>
      <code className="block overflow-x-auto rounded-button bg-ground px-3 py-2 font-mono text-caption text-ink">{cmd}</code>
      {has && picked && <p className="text-caption text-muted">The result below is the last run the engine checked.</p>}
    </section>
  );
}

export default function PaymentRun({ client, url, heldCsv }: { client: string; url?: string; heldCsv?: string }) {
  const [run, setRun] = useState<Run | null>(null);
  const [state, setState] = useState<"loading" | "absent" | "error" | "ok">(url ? "loading" : "absent");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!url) return;
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Run) => { setRun(j); setState("ok"); })
      .catch((e) => setState(e === 404 ? "absent" : "error"));
  }, [url, tries]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Check client={client} has={state === "ok"} />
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
                {run.name} · run of {fmtDate(run.date)} · built from {fileCount(run)} files · <a className={`inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap align-bottom ${link}`} title={run.run.file} href={href(run.lines[0]?.source ?? { file: run.run.file, root: "firm" })}>{run.run.file.split("/").pop()}</a>
              </p>
            </div>
            {heldCsv && run.summary.hold > 0 && <a href={heldCsv} download className="btn-ghost min-h-11!">Download held lines (CSV)</a>}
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
                        {r.sources.map((s, i) => <a key={i} href={href(s)} title={s.file} className={`mr-2 inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap align-bottom text-caption text-muted ${link}`}>{label(s)}</a>)}
                      </p>
                    ))}
                  </div>
                  <div className="flex items-baseline gap-3 md:flex-col md:items-end md:gap-1 max-md:row-start-2 max-md:justify-between">
                    <a href={href(l.source)} title={`From ${label(l.source)}`} className={`text-body tabular-nums text-ink ${link}`}>{l.display}</a>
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
