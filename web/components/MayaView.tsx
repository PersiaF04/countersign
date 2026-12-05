"use client";

// Maya's (client) side of the deal check: phone-first messaging view, real data from deal.json only.
import { useEffect, useState } from "react";
import type { Deal } from "../lib/deal";

type Saved = { ok: boolean; text: string; reason?: string };

const FIONA_TEL = "tel:+442079460190";
const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fmtStamp = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso.endsWith("Z") ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })}`;
};
// Engine prose: ISO dates read as "9 Feb 2027"; money and dates stay unbroken.
const Prose = ({ t }: { t: string }) => (
  <>
    {t.split(/(-?£[\d,]+(?:\.\d+)?|\d{4}-\d{2}-\d{2})/).map((p, i) =>
      i % 2 ? <span key={i} className="num whitespace-nowrap">{/^\d{4}-/.test(p) ? fmtDate(p) : p}</span> : p,
    )}
  </>
);
const ANSWER: Record<string, string> = {
  yes: "Yes, you can take this deal.",
  yes_only_if: "Yes, only if these conditions are met.",
  no: "No, don't take this deal as offered.",
};

function Bubble({ label, time, children }: { label?: string; time?: string; children: React.ReactNode }) {
  return (
    <article className="rise-in min-w-0 rounded-[16px] rounded-tl-[4px] border border-line bg-paper px-4 py-4">
      {(label || time) && (
        <div className="mb-2 flex items-baseline justify-between gap-2 text-xs text-muted">
          <span className="font-medium text-ink">{label}</span>
          {time && <time className="num shrink-0">{time}</time>}
        </div>
      )}
      {children}
    </article>
  );
}

export default function MayaView() {
  const [deal, setDeal] = useState<Deal | null>(null);
  const [err, setErr] = useState(false);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    fetch("/data/deal.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDeal)
      .catch(() => setErr(true));
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim() || busy) return;
    setBusy(true);
    let s: Saved = { ok: false, text: "Not sent: we couldn't reach Keane & Keith. Please try again." };
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item: "question_for_maya", action: "edit", by: "Maya", note: reply.trim() }),
      });
      const j = await r.json();
      if (j.persisted) s = { ok: true, text: "Saved for Fiona's team." };
      else if (/did not confirm/.test(j.error ?? "")) s = { ok: false, text: "We couldn't confirm it arrived. Please check with Fiona before sending again.", reason: j.error };
      else s = { ok: false, text: "Not saved: your answer hasn't reached Fiona's team yet.", reason: j.error ?? j.reason };
    } catch {}
    setSaved(s);
    setBusy(false);
  }

  if (err) return <main className="mx-auto max-w-[430px] p-6 text-[15px] text-muted">We couldn&apos;t load your deal check right now. Please try again shortly.</main>;
  if (!deal) return <main className="mx-auto max-w-[430px] p-6 text-[15px] text-muted">Loading your message…</main>;

  const { offer, verdict } = deal;
  const q = deal.question_for_maya;
  const held = deal.alerts.filter((a) => a.payment_held === true);
  const stamp = fmtStamp(deal.trigger?.when);

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-ground">
      {deal.fixture && <div className="bg-ink px-4 py-2 text-center text-sm text-paper">Sample data</div>}
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col sm:border-x sm:border-line">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-ground px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-sm font-semibold text-green">
            FK
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold leading-tight text-ink">Fiona (via her agent)</p>
            <p className="truncate text-xs text-muted">Keane &amp; Keith · Steamline deal</p>
          </div>
          {stamp && <time className="num shrink-0 text-xs text-muted">{stamp}</time>}
        </header>

        <main className="flex flex-1 flex-col gap-3 px-4 py-4">
          <Bubble label="Fiona (via her agent)" time={stamp}>
            <h1 className="display-title text-[24px] leading-[1.2] text-ink">
              {ANSWER[verdict.answer] ?? verdict.answer.replace(/_/g, " ")}
            </h1>
            {verdict.headline && <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{verdict.headline}.</p>}
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[14px]">
              <dt className="text-muted">Order</dt><dd className="num break-words">{offer.kg_per_month.toLocaleString("en-GB")} kg/month · {offer.months} months</dd>
              <dt className="text-muted">Starts</dt><dd className="num">{fmtDate(offer.start)}</dd>
              <dt className="text-muted">Terms</dt><dd className="num">{offer.payment_days} days after invoice</dd>
              <dt className="text-muted">Reply by</dt><dd className="num">{fmtDate(offer.reply_by)}</dd>
            </dl>
            {verdict.conditions.length > 0 && (
              <ol className="mt-4 flex flex-col gap-2.5 border-t border-line pt-3">
                {verdict.conditions.map((c, i) => {
                  const [head, ...rest] = c.split(": ");
                  return (
                    <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
                      <span className="num mt-0.5 shrink-0 text-xs text-muted">{i + 1}.</span>
                      <span className="min-w-0 break-words">
                        {rest.length ? (
                          <><strong className="font-semibold text-ink"><Prose t={head} /></strong>: <span className="text-muted"><Prose t={rest.join(": ")} /></span></>
                        ) : (
                          <Prose t={c} />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Bubble>

          {q && (
            <Bubble label="One question for you">
              <p className="text-[16px] font-medium leading-snug text-ink">{q.text}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{q.why}</p>
            </Bubble>
          )}

          {held.map((a) => (
            <Bubble key={a.id} label="Payment on hold">
              <p className="text-[15px] leading-relaxed text-ink">We&apos;re checking a change of bank details before paying. Nothing needed from you.</p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-2.5 text-[14px]">
                {typeof a.invoice === "string" && <><dt className="text-muted">Invoice</dt><dd className="num">{a.invoice}</dd></>}
                {a.amount && <><dt className="text-muted">Amount</dt><dd className="num">{a.amount.display}</dd></>}
                {typeof a.due === "string" && <><dt className="text-muted">Due</dt><dd className="num">{fmtDate(a.due)}</dd></>}
              </dl>
            </Bubble>
          ))}
        </main>

        <footer className="border-t border-line bg-ground px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <a href={FIONA_TEL} role="button" className="btn-light min-h-[48px] w-full text-[15px]">
            Call Fiona
          </a>
          <div className="mt-2 flex flex-col gap-1">
            {q && (
              <details className="text-[14px]">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-center text-muted underline decoration-line underline-offset-4 hover:text-ink">
                  Reply in writing instead
                </summary>
                <form onSubmit={send} className="pb-2 pt-1">
                  <label htmlFor="maya-reply" className="block text-xs text-muted">Your answer</label>
                  <textarea
                    id="maya-reply"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    rows={3}
                    className="mt-1.5 w-full rounded-[12px] border border-line bg-paper p-3 text-[15px] text-ink"
                  />
                  <button
                    type="submit"
                    disabled={busy || !reply.trim()}
                    className="mt-1 inline-flex min-h-[44px] items-center bg-transparent px-1 text-[14px] font-medium text-ink underline underline-offset-4 disabled:text-muted"
                  >
                    {busy ? "Sending…" : "Send to Fiona"}
                  </button>
                  {saved && (
                    <div role="status" className={`mt-2 text-[14px] ${saved.ok ? "text-green" : "text-alert"}`}>
                      {saved.text}
                      {saved.reason && <details className="mt-1 text-xs text-muted"><summary>Details</summary>{saved.reason}</details>}
                    </div>
                  )}
                </form>
              </details>
            )}
            <a href="/" className="flex min-h-[44px] items-center justify-center text-xs text-muted hover:text-ink">
              Fiona&apos;s review screen
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
