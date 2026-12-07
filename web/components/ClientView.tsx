"use client";

// The client's side of their cases: phone-first messaging view from the reviewer, real case data only.
import { Fragment, useState } from "react";
import type { Case } from "../lib/cases";
import { figureSources, type Catch } from "../lib/catches";
import { sourceUrl } from "../lib/sourceLink";
import { FIRM, IS_SAMPLE_FIRM, REVIEWER, REVIEWER_TEL, SAMPLE_DATA_LABEL } from "../lib/firm";
import { Cascade, CascadeItem } from "../lib/motion";
import { clientLinkToken } from "./ClientLinkResolve";
import TaxPot, { type TaxPotData } from "./TaxPot";

type Saved = { ok: boolean; text: string; reason?: string };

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
  act: "Action needed.",
};
const AGENT = `${REVIEWER} (via her agent)`;

function Bubble({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <CascadeItem as="article" className="min-w-0 rounded-card rounded-tl-pill border border-line bg-paper px-4 py-4">
      {label && <p className="mb-2 text-caption font-medium text-ink">{label}</p>}
      {children}
    </CascadeItem>
  );
}

function CaseMessages({ c, many }: { c: Case; many: boolean }) {
  const Title = many ? "h2" : "h1";
  const ids = c.verdict.figures as unknown as string[];
  const figs = c.figures.filter((f) => ids.includes(f.id));
  const held = c.alerts.filter((a) => a.payment_held === true);
  return (
    <Cascade as="section" id={c.id} aria-label={c.title} className="flex scroll-mt-20 flex-col gap-3">
      {c.ask.text && (
        <p className="ml-8 self-end rounded-card rounded-tr-pill bg-paper/60 px-4 py-3 text-body-lg break-words text-ink">
          <span className="sr-only">You asked: </span>{c.ask.text}
        </p>
      )}
      <Bubble label={AGENT}>
        <Title className="display-title text-display leading-[1.2] text-ink">
          {ANSWER[c.verdict.answer] ?? c.verdict.answer.replace(/_/g, " ")}
        </Title>
        {c.verdict.headline && <p className="mt-2 text-body-lg leading-relaxed text-muted"><Prose t={c.verdict.headline} />.</p>}
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-body">
          {figs.map((f) => (
            <Fragment key={f.id}><dt className="text-muted">{f.label}</dt><dd className="num">{f.display}</dd></Fragment>
          ))}
          {c.due && <><dt className="text-muted">Reply by</dt><dd className="num">{fmtDate(c.due)}</dd></>}
        </dl>
        {c.verdict.conditions.length > 0 && (
          <ol className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
            {c.verdict.conditions.map((t, i) => {
              const [head, ...rest] = t.split(": ");
              return (
                <li key={i} className="flex gap-2 text-body-lg leading-relaxed">
                  <span className="num mt-1 shrink-0 text-caption text-muted">{i + 1}.</span>
                  <span className="min-w-0 break-words">
                    {rest.length ? (
                      <><strong className="font-semibold text-ink"><Prose t={head} /></strong>: <span className="text-muted"><Prose t={rest.join(": ")} /></span></>
                    ) : (
                      <Prose t={t} />
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Bubble>

      {c.question && (
        <Bubble label="One question for you">
          <p className="text-body-lg font-medium leading-snug text-ink">{c.question.text}</p>
          {c.question.why && <p className="mt-2 text-body leading-relaxed text-muted">{c.question.why}</p>}
        </Bubble>
      )}

      {held.map((a) => (
        <Bubble key={a.id} label="Payment on hold">
          <p className="text-body-lg leading-relaxed text-ink">We&apos;re checking a change of bank details before paying. Nothing needed from you.</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-2 text-body">
            {typeof a.invoice === "string" && <><dt className="text-muted">Invoice</dt><dd className="num">{a.invoice}</dd></>}
            {a.amount && <><dt className="text-muted">Amount</dt><dd className="num">{a.amount.display}</dd></>}
            {typeof a.due === "string" && <><dt className="text-muted">Due</dt><dd className="num">{fmtDate(a.due)}</dd></>}
          </dl>
        </Bubble>
      ))}
    </Cascade>
  );
}

export default function ClientView({ cases, taxPot, catches = [] }: { cases: Case[]; taxPot?: TaxPotData | null; catches?: Catch[] }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);

  const { client } = cases[0];
  const many = cases.length > 1;
  const asked = cases.find((c) => c.question);
  const stamp = fmtStamp(cases[0].ask.when);
  const fixture = cases.some((c) => (c.raw as { fixture?: boolean } | undefined)?.fixture);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!asked || !reply.trim() || busy) return;
    setBusy(true);
    let s: Saved = { ok: false, text: `Not saved: we couldn't reach ${FIRM}. Please try again.` };
    try {
      // A signed client link (#400) carries its token as #link= in the fragment (#533; ?token= from older
      // links still works); it answers through /api/client-reply, which works with auth on or off. Without
      // one the answer goes through /api/decisions as before (open while auth is off).
      const token = clientLinkToken();
      const r = token
        ? await fetch("/api/client-reply", {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
            body: JSON.stringify({ item: `question:${asked.id}`, note: reply.trim() }),
          })
        : await fetch("/api/decisions", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ item: `question:${asked.id}`, action: "edit", by: client.contact.split(" ")[0], note: reply.trim() }),
          });
      const j = await r.json();
      if (r.status === 410) s = { ok: false, text: `This link has already been used to answer. Ask ${REVIEWER} for a new one to send more.`, reason: j.error };
      else if (j.persisted) s = { ok: true, text: `Saved for ${REVIEWER}'s team.` };
      else if (/did not confirm/.test(j.error ?? "")) s = { ok: false, text: `We couldn't confirm it arrived. Please check with ${REVIEWER} before sending again.`, reason: j.error };
      else s = { ok: false, text: `Not saved: your answer hasn't reached ${REVIEWER}'s team yet.`, reason: j.error ?? j.reason };
    } catch {}
    setSaved(s);
    setBusy(false);
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-ground">
      {(IS_SAMPLE_FIRM || fixture) && (
        <div role="region" aria-label={SAMPLE_DATA_LABEL} className="border-b border-amber-line bg-paper px-4 py-2 text-center text-caption text-ink">
          <span className="pill pending mr-2">{SAMPLE_DATA_LABEL}</span>
          <span className="text-muted">{FIRM} sample firm</span>
        </div>
      )}
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col sm:border-x sm:border-line">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-ground px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card border border-line bg-paper text-body font-semibold text-green">
            {REVIEWER[0]}{FIRM[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-lg font-semibold leading-tight text-ink">{AGENT}</p>
            <p className="truncate text-caption text-muted">{FIRM} · {client.name}</p>
          </div>
          {!many && stamp && <time className="num shrink-0 text-caption text-muted">Asked {stamp}</time>}
        </header>

        <main className="flex flex-1 flex-col gap-3 px-4 py-4">
          {many && (
            <nav aria-labelledby="client-cases">
              <h1 id="client-cases" className="text-caption font-medium text-muted">Your questions</h1>
              <ul className="mt-1 flex flex-col">
                {cases.map((c) => (
                  <li key={c.id}>
                    <a href={`#${c.id}`} className="flex min-h-[44px] items-center text-body-lg text-ink underline decoration-line underline-offset-4">{c.title}</a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {cases.map((c) => <CaseMessages key={c.id} c={c} many={many} />)}
          {taxPot && taxPot.rows.length > 0 && <TaxPot pot={taxPot} />}
          {catches.length > 0 && (
            <Cascade as="section" aria-labelledby="client-spotted" className="flex flex-col gap-3">
              <Bubble>
                <h2 id="client-spotted" className="mb-2 text-caption font-medium text-ink">Also spotted</h2>
                <ol className="flex flex-col">
                  {catches.map(({ alert: a }) => {
                    const srcs = a.amount ? figureSources(a.amount) : [];
                    const due = (a.due ?? a.deadline) as string | null | undefined;
                    return (
                      <li key={a.id} className="border-t border-line py-2 first:border-t-0 first:pt-0">
                        <p className="text-body-lg leading-snug text-ink">{a.title}</p>
                        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body">
                          {a.amount && <><dt className="text-muted">{a.amount.label === "Amount" ? "Amount" : "At risk"}</dt><dd className="num">{a.amount.display}</dd></>}
                          {due && <><dt className="text-muted">Due</dt><dd className="num">{fmtDate(due)}</dd></>}
                          {srcs.length > 0 && (
                            <>
                              <dt className="text-muted">{srcs.length > 1 ? "Sources" : "Source"}</dt>
                              <dd className="min-w-0 break-all">
                                {srcs.map((s, i) => {
                                  const href = sourceUrl(s);
                                  const name = s.file?.split("/").pop() ?? (s as { file_id?: string }).file_id ?? "record";
                                  return href ? (
                                    <a key={i} href={href} target="_blank" rel="noreferrer" className="mr-3 inline-flex min-h-11 items-center font-mono text-caption text-muted underline underline-offset-4 hover:text-ink">{name}</a>
                                  ) : (
                                    <span key={i} className="mr-3 inline-flex min-h-11 items-center font-mono text-caption text-muted">{name}</span>
                                  );
                                })}
                              </dd>
                            </>
                          )}
                        </dl>
                      </li>
                    );
                  })}
                </ol>
              </Bubble>
            </Cascade>
          )}
          <a href="/desk" className="mt-auto flex min-h-[44px] items-center justify-center text-caption text-muted hover:text-ink">
            {REVIEWER}&apos;s review screen
          </a>
        </main>

        <footer className="sticky bottom-0 z-10 max-h-[70dvh] overflow-y-auto border-t border-line bg-ground px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <a href={REVIEWER_TEL} role="button" className="btn-light min-h-12! w-full text-body-lg">
            {`Call ${REVIEWER}`}
          </a>
          {asked && (
            <details className="text-body">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-center text-muted underline decoration-line underline-offset-4 hover:text-ink">
                Reply in writing instead
              </summary>
              <form onSubmit={send} className="pb-2 pt-1">
                <label htmlFor="client-reply" className="block text-caption text-muted">Your answer</label>
                <textarea
                  id="client-reply"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  rows={3}
                  className="mt-1 w-full rounded-card border border-line bg-paper p-3 text-body-lg text-ink"
                />
                <button
                  type="submit"
                  disabled={busy || !reply.trim()}
                  className="mt-1 inline-flex min-h-[44px] items-center bg-transparent px-1 text-body font-medium text-ink underline underline-offset-4 disabled:text-muted"
                >
                  {busy ? "Sending…" : `Send to ${REVIEWER}`}
                </button>
                {saved && (
                  <div role="status" className={`mt-2 text-body ${saved.ok ? "text-green" : "text-alert"}`}>
                    {saved.text}
                    {saved.reason && <details className="text-caption text-muted"><summary className="flex min-h-[44px] cursor-pointer items-center">Details</summary>{saved.reason}</details>}
                  </div>
                )}
              </form>
            </details>
          )}
        </footer>
      </div>
    </div>
  );
}
