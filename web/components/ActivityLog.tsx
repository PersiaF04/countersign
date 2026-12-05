"use client";

import { useCallback, useEffect, useState } from "react";

import type { LogResult } from "../lib/decisionLog";

// Decision log: every approve / edit / hold as recorded by GET /api/decisions, refetched whenever a
// "decision-recorded" event fires (the deal view and agent run dispatch it after each POST).
export const DECISION_EVENT = "decision-recorded";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function ActivityLog() {
  const [log, setLog] = useState<LogResult | null>(null);
  const [off, setOff] = useState("");

  const load = useCallback(() => {
    fetch("/api/decisions", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(`HTTP ${r.status}`)))
      .then((j: LogResult) => { setLog(j); setOff(j.error ?? ""); })
      .catch((e) => setOff(`log store not connected: ${e instanceof Error ? e.message : e}`));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(DECISION_EVENT, load);
    return () => window.removeEventListener(DECISION_EVENT, load);
  }, [load]);

  const rows = log?.decisions ?? [];
  return (
    <section id="sec-Z3" className="on-dark card min-w-0 scroll-mt-16">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="card-title">Decision log</h2>
        <span className="flex items-center gap-2">
          {log && !off && <span className={`pill ${log.durable ? "ok" : "pending"}`}>{log.durable ? "Vercel KV" : "session only"}</span>}
          <span className="pill">Z3</span>
        </span>
      </div>
      {log?.note && !off && <p className="mb-2 font-mono text-[10.5px] text-muted">{log.note}</p>}
      {off ? (
        <p className="rounded-[3px] bg-alert-soft px-2.5 py-2 font-mono text-[10.5px] text-alert">{off[0].toUpperCase() + off.slice(1)}</p>
      ) : !log ? (
        <p className="font-mono text-[10.5px] text-muted">Loading decision log…</p>
      ) : rows.length === 0 ? (
        <p className="font-mono text-[10.5px] text-muted">{log.durable ? "No decisions recorded yet." : "No decisions recorded this session."}</p>
      ) : (
        <ul className="text-[13px]">
          {rows.map((d, i) => (
            <li key={`${d.at}-${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
              <span className="min-w-0 break-words"><span className="font-medium capitalize">{d.action}</span> <span className="font-mono text-[12px]">{d.item}</span> <span className="text-muted">by {d.by}</span></span>
              <span className="num text-[11px] text-muted">{when(d.at)}</span>
              {d.note && <p className="col-span-2 text-xs text-[#ccc]">{d.note}</p>}
              <span className={`pill col-span-2 w-fit whitespace-normal ${d.persisted ? "ok" : "pending"}`}>
                {d.persisted ? `Saved to ${d.via ?? "n8n"}${d.id ? ` #${d.id}` : ""}` : `Not saved to n8n${d.error ? `: ${d.error}` : ""}`}
              </span>
              {d.logError && <span className="pill missing col-span-2 w-fit whitespace-normal">Not in the durable log: {d.logError}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
