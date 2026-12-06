"use client";

import type { Source } from "../lib/deal";
import { REVIEWER } from "../lib/firm";
import { gbp } from "../lib/scenario";
import Button from "./Button";

// Shape from engine/CONTRACT.md (intake-<client>.json): a recorded run of engine/intake.py match_pending.
export type Proposal = {
  match_id: string;
  line: { date: string; pence: number; payee: string; source: Source };
  document: { supplier: string; channel: string; file: string; source: Source };
  confidence: "high" | "medium";
  reason: string;
};
export type Action = "approve" | "reject";
export type Done = { action?: string; ok: boolean; text: string };
type Open = (d: { title: string; sources: Source[] }) => void;

// One decision to /api/decisions; the text says whether it was really saved.
export async function decide(id: string, action: Action = "approve"): Promise<Done> {
  try {
    const r = await fetch("/api/decisions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ item: `receipt:${id}`, action, by: REVIEWER, at: new Date().toISOString() }),
    });
    const j = await r.json();
    if (j.persisted) return { action, ok: true, text: `Saved via ${j.via}` };
    return { action, ok: false, text: j.error ? `Not saved: ${j.error}` : "Not saved: no store configured" };
  } catch {
    return { action, ok: false, text: "Not saved: request failed" };
  }
}

type Props = { proposals: Proposal[]; saved: Record<string, Done>; busy: boolean; decide: (p: Proposal, a: Action) => void; open: Open };
export default function IntakeProposals({ proposals, saved, busy, decide, open }: Props) {
  return (
    <section className="on-dark card" aria-labelledby="intake-head">
      <h2 id="intake-head" className="card-title">Intake proposals <span className="pill ml-1 align-middle">{proposals.length}</span></h2>
      <p className="mt-1 text-caption text-muted max-md:text-body">Recorded replay of the engine&apos;s receipt matcher, not the live evidence store. Approve and Reject go to the decision log.</p>
      <ul className="mt-2 divide-y divide-line">
        {proposals.map((p) => {
          const d = saved[p.match_id];
          return (
            <li key={p.match_id} className="aprow sm:flex-nowrap">
              <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                <div className="text-body font-semibold">{p.document.supplier}</div>
                <button aria-haspopup="dialog" onClick={() => open({ title: `Statement line: ${p.line.payee}`, sources: [p.line.source] })}
                  className="num text-left text-caption text-muted underline decoration-dotted underline-offset-2 hover:text-ink max-md:text-body">Statement {p.line.date} · {p.line.payee}</button>
                <p className="text-caption text-muted max-md:text-body"><span className={`pill ${p.confidence === "high" ? "ok" : "info"} mr-1`}>{p.confidence === "high" ? "High" : "Medium"} confidence</span>{p.reason}</p>
              </div>
              <button aria-haspopup="dialog" onClick={() => open({ title: `Receipt: ${p.document.supplier}`, sources: [{ file: p.document.file }, p.document.source] })}
                className="pill ok hover:brightness-125">Open receipt ({p.document.channel})</button>
              <span className="num w-24 text-right text-body-lg font-semibold">{gbp(p.line.pence)}</span>
              <div className="flex min-w-0 basis-full flex-wrap justify-end gap-2 text-caption sm:w-56 sm:flex-none sm:basis-auto">
                {d?.ok ? (
                  <span className={`pill ${d.action !== "reject" ? "ok" : "missing"} whitespace-normal`}>{d.action === "reject" ? "Rejected" : "Approved"}: {d.text}</span>
                ) : <>
                  {d && <span className="pill missing order-last whitespace-normal">{d.text}</span>}
                  <Button reason={busy ? "Saving the last decision" : undefined} onClick={() => decide(p, "reject")} aria-label={`Reject match ${p.document.supplier} ${gbp(p.line.pence)}`}>Reject</Button>
                  <Button kind="primary" reason={busy ? "Saving the last decision" : undefined} onClick={() => decide(p, "approve")} aria-label={`Approve match ${p.document.supplier} ${gbp(p.line.pence)}`}>Approve</Button>
                </>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
