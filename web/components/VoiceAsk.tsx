"use client";
// Maya asks a what-if out loud (hold to talk) or types it; /api/voice answers from the engine's scenario table.
import { useRef, useState } from "react";
import type { Scenario } from "../lib/deal";
import { publish } from "../lib/activity";

interface Reply { voice?: boolean; transcript?: string; scenario?: Scenario | null; answer?: string; audio?: string; error?: string }

const gbp = (p: number) =>
  (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function VoiceAsk({ onConfirm }: { onConfirm: (s: Scenario) => void }) {
  const [reply, setReply] = useState<Reply | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);

  async function send(init: RequestInit) {
    setBusy(true);
    try {
      const r = (await (await fetch("/api/voice", { method: "POST", ...init })).json()) as Reply;
      setReply(r);
      publish(r.error ? `Voice error: ${r.error}` : `${r.transcript ? `"${r.transcript}" → ` : ""}${r.answer ?? "no answer"}${r.voice === false ? " (voice off)" : ""}`, r.error ? "alert" : "info", "voice");
      if (r.audio) void new Audio(`data:audio/mpeg;base64,${r.audio}`).play().catch(() => {});
    } catch (e) {
      setReply({ error: (e as Error).message });
      publish(`Voice error: ${(e as Error).message}`, "alert", "voice");
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const form = new FormData();
        form.append("audio", new Blob(chunks, { type: mr.mimeType || "audio/webm" }), "question.webm");
        void send({ body: form });
      };
      mr.start();
      recorder.current = mr;
      setRec(true);
    } catch {
      setReply({ error: "Microphone not available. Type the question instead." });
    }
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current = null;
    setRec(false);
  }

  const s = reply?.scenario;
  return (
    <div className="mt-4 space-y-3 rounded-[10px] border border-line bg-ground p-3.5 text-sm">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber">Ask it out loud</div>
      <div className="flex flex-wrap items-center gap-2">
        <button onPointerDown={start} onPointerUp={stop} onPointerLeave={() => rec && stop()} disabled={busy} aria-pressed={rec}
          onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); if (!rec) void start(); } }}
          onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stop(); }}
          className={`${rec ? "btn-ghost border-alert! text-alert!" : "btn-light"}`}>
          {rec ? "Listening… release to ask" : "Hold to talk"}
        </button>
        <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send({ headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }); }}>
          <input id="voice-ask" aria-label="Ask a what-if question" value={text} onChange={(e) => setText(e.target.value)} placeholder="What if Steamline pays in 30 days at 18%?"
            className="min-h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-paper px-2.5 text-[13px] placeholder:text-[#666]" />
          <button disabled={busy} className="btn-ghost">Ask</button>
        </form>
      </div>
      <div aria-live="polite" className="space-y-3 empty:-mt-3">
      {busy && <p className="text-muted">Working it out…</p>}
      {reply?.voice === false && <p className="text-muted">Voice off: no ElevenLabs key</p>}
      {reply?.error && <p className="text-alert">{reply.error}</p>}
      {reply?.transcript && <p className="text-muted">You asked: &ldquo;{reply.transcript}&rdquo;</p>}
      {reply?.answer && <p className="font-medium">{reply.answer}</p>}
      </div>
      {s && (
        <>
          <p className="num text-[11px] text-muted">
            Scenario: {s.payment_days} days · {Math.round(s.roast_loss * 100)}% roast loss · lowest {gbp(s.low_pence)} on {s.low_date} · extra cash {gbp(s.extra_cash_pence)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onConfirm(s)} className="btn-light">Confirm: use this for the reply</button>
            <button onClick={() => { setReply(null); setText(""); }} className="btn-ghost">Try again</button>
          </div>
        </>
      )}
    </div>
  );
}
