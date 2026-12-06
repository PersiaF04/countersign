"use client";
// Ask the pocket FD yourself: the question goes to /api/voice with a case_id and the answer comes back
// built from that case's engine figures and its own rule, spoken when ElevenLabs is connected.
import { useState } from "react";
import type { Rule, Source } from "../../lib/deal";
import SourceChip from "../landing/SourceChip";
import Button from "../Button";

export interface AskOption { caseId: string; contact: string; label: string; ask: string }
interface Reply { answer?: string; rule?: Rule | null; figures?: { id: string; label: string; display: string; source?: Source }[]; voice?: boolean; audio?: string; error?: string }

export default function PocketFdAsk({ options, reviewer }: { options: AskOption[]; reviewer: string }) {
  const [pick, setPick] = useState(options[0]);
  const [text, setText] = useState(options[0]?.ask ?? "");
  const [reply, setReply] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask() {
    setBusy(true);
    try {
      const r = (await (await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, case_id: pick.caseId }) })).json()) as Reply;
      setReply(r);
      if (r.audio) void new Audio(`data:audio/mpeg;base64,${r.audio}`).play().catch(() => {});
    } catch (e) {
      setReply({ error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-line pt-4 text-body">
      <div className="text-caption font-semibold uppercase tracking-[0.08em] text-amber">Ask it yourself</div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Whose question">
        {options.map((o) => (
          <button key={o.caseId} type="button" aria-pressed={o.caseId === pick.caseId} className={`btn-ghost${o.caseId === pick.caseId ? " border-amber! text-ink!" : ""}`}
            onClick={() => { setPick(o); setText(o.ask); setReply(null); }}>{o.label}</button>
        ))}
      </div>
      <form className="flex min-w-0 flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void ask(); }}>
        <input aria-label={`Question from ${pick.contact}`} value={text} onChange={(e) => setText(e.target.value)}
          className="min-h-11 min-w-0 flex-1 basis-56 rounded-button border border-line bg-paper px-2 text-body placeholder:text-muted" />
        <Button kind="primary" type="submit" busy={busy}>Ask</Button>
      </form>
      <div aria-live="polite" className="flex min-w-0 flex-col gap-2 empty:hidden">
        {busy && <p className="text-muted">Working it out…</p>}
        {reply?.error && <p className="text-alert">{reply.error}</p>}
        {reply?.answer && (
          <>
            <p className="font-medium">{reply.answer.split("\n\n")[0]}</p>
            {reply.rule && <p>The rule that changed it: <a className="underline" href={reply.rule.url} target="_blank" rel="noreferrer">{reply.rule.name}</a></p>}
            <ul className="flex flex-col gap-1 text-muted" aria-label="Figures in this answer">
              {reply.figures?.map((f) => (
                <li key={f.id}><span className="num text-ink">{f.display}</span> {f.label} {f.source && <SourceChip source={f.source} />}</li>
              ))}
            </ul>
            <p className="text-muted"><a className="underline" href={`/cases/${pick.caseId}`}>Open the case and its sources</a></p>
            <p className="text-caption text-muted">
              The answer to {pick.label}, whatever the wording: free-form questions go to {reviewer}. Built from the engine&apos;s checked figures, no model. {reply.voice ? "Spoken by ElevenLabs." : "Text only: voice not connected."} A draft until {reviewer} countersigns it.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
