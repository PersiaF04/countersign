"use client";

// Maya's (client) side of the deal check: plain language, read on a phone, everything from deal.json.
import { useEffect, useState } from "react";
import type { Deal } from "../lib/deal";

type Saved = { ok: boolean; text: string; reason?: string };

// Date-only ISO strings parse as UTC midnight; format in UTC so they never shift a day west of London.
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
// Engine prose: ISO dates read as "9 Feb 2027"; money and dates never break across lines.
const Prose = ({ t }: { t: string }) => (
  <>
    {t.split(/(-?£[\d,]+(?:\.\d+)?|\d{4}-\d{2}-\d{2})/).map((p, i) =>
      i % 2 ? <span key={i} className="num whitespace-nowrap">{/^\d{4}-/.test(p) ? fmtDate(p) : p}</span> : p,
    )}
  </>
);
const ANSWER: Record<string, string> = { yes: "yes", yes_only_if: "yes, only if these conditions are met", no: "no" };

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="on-dark card">
      <h2 className="card-title mb-3">{title}</h2>
      {children}
    </section>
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

  async function send() {
    setBusy(true);
    let s: Saved = { ok: false, text: "Not sent: we couldn't reach Keane & Keith. Please try again." };
    try {
      const r = await fetch("/api/decisions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item: "question_for_maya", action: "edit", by: "Maya", note: reply.trim() }),
      });
      const j = await r.json();
      if (j.persisted) s = { ok: true, text: "Sent. Fiona's team has your answer." };
      else if (/did not confirm/.test(j.error ?? "")) s = { ok: false, text: "We couldn't confirm it arrived. Please check with Fiona before sending again.", reason: j.error };
      else s = { ok: false, text: "Not saved: your answer hasn't reached Fiona's team yet.", reason: j.error ?? j.reason };
    } catch {}
    setSaved(s);
    setBusy(false);
  }

  if (err) return <main className="p-6 text-muted">We couldn&apos;t load your deal check right now. Please try again shortly.</main>;
  if (!deal) return <main className="p-6 text-muted">Loading your deal check…</main>;

  const { offer, verdict } = deal;
  const q = deal.question_for_maya;
  const held = deal.alerts.filter((a) => a.payment_held === true);

  return (
    <div className="min-h-screen pb-10">
      {deal.fixture && <div className="bg-ink px-4 py-2 text-center text-sm text-paper">Sample data</div>}
      <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-5">
        <header className="pb-1">
          <span className="pill">Keane &amp; Keith</span>
          <h1 className="display-title mt-2 text-[24px]">Your Steamline deal, checked by Keane &amp; Keith</h1>
        </header>

        <Card title="Where things stand">
          <p className="text-[15px] leading-snug">Fiona&apos;s agent has reviewed it: <strong className="text-green">{ANSWER[verdict.answer] ?? verdict.answer.replace(/_/g, " ")}</strong>.</p>
          {verdict.headline && <p className="mt-2 text-[13.5px] text-muted">{verdict.headline}.</p>}
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[13px]">
            <dt className="text-muted">Order size</dt><dd className="num">{offer.kg_per_month.toLocaleString("en-GB")} kg a month</dd>
            <dt className="text-muted">Length</dt><dd className="num">{offer.months} months from {fmtDate(offer.start)}</dd>
            <dt className="text-muted">Steamline pays</dt><dd className="num">{offer.payment_days} days after invoice</dd>
            <dt className="text-muted">Reply to Steamline by</dt><dd className="num">{fmtDate(offer.reply_by)}</dd>
          </dl>
        </Card>

        {verdict.conditions.length > 0 && (
          <Card title="The conditions">
            <ol className="flex flex-col gap-3">
              {verdict.conditions.map((c, i) => {
                const [head, ...rest] = c.split(": ");
                return (
                  <li key={i} className="flex gap-3 text-[14px] leading-snug">
                    <span className="num mt-px text-muted">{i + 1}</span>
                    <span>{rest.length ? <><strong className="font-semibold"><Prose t={head} /></strong>: <span className="text-muted"><Prose t={rest.join(": ")} /></span></> : <Prose t={c} />}</span>
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        {q && (
          <Card title="One question for you">
            <p className="text-[15px] font-medium leading-snug">{q.text}</p>
            <p className="mt-2 text-[13px] text-muted">Why we&apos;re asking: {q.why}</p>
            <label htmlFor="maya-reply" className="mt-4 block text-xs text-muted">Your answer</label>
            <textarea id="maya-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={4}
              className="mt-1 w-full rounded-[6px] border border-line bg-ground p-3 text-[15px] text-ink" />
            <button onClick={send} disabled={busy || !reply.trim()} className="btn-light mt-2 w-full min-h-11!">
              {busy ? "Sending…" : "Send to Fiona"}
            </button>
            {saved && (
              <div role="status" className={`mt-3 text-[13px] ${saved.ok ? "text-green" : "text-alert"}`}>
                {saved.text}
                {saved.reason && <details className="mt-1 text-xs text-muted"><summary>Details</summary>{saved.reason}</details>}
              </div>
            )}
          </Card>
        )}

        {held.map((a) => (
          <Card key={a.id} title="A payment is on hold: nothing needed from you">
            <p className="text-[14px] leading-snug">We&apos;re checking a change of bank details before paying. You don&apos;t need to do anything.</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[13px]">
              {typeof a.invoice === "string" && <><dt className="text-muted">Invoice</dt><dd className="num">{a.invoice}</dd></>}
              {a.amount && <><dt className="text-muted">Amount</dt><dd className="num">{a.amount.display}</dd></>}
              {typeof a.due === "string" && <><dt className="text-muted">Due</dt><dd className="num">{fmtDate(a.due)}</dd></>}
            </dl>
          </Card>
        ))}

        <a href="/" className="mt-2 text-center text-xs text-muted hover:text-ink">Fiona&apos;s review screen</a>
      </main>
    </div>
  );
}
