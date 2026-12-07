"use client";

// A signed client reply link (#533) points at /client/<id>#case=<id>&link=<token>. The token sits in the
// fragment, so the server never sees it: this shell reads it in the browser, asks /api/client-reply for the
// reply surface the link claims (question only, per docs/auth.md), and renders it. No valid link, no case —
// the page never falls back to bundled or private data.
import { useEffect, useState } from "react";
import type { Case } from "../lib/cases";
import type { Catch } from "../lib/catches";
import { FIRM, REVIEWER, REVIEWER_TEL } from "../lib/firm";
import ClientView from "./ClientView";
import type { TaxPotData } from "./TaxPot";

const linkParams = () => {
  const h = window.location.hash.replace(/^#/, "");
  return new URLSearchParams(h.includes("=") ? h : h.replace(/^[^&]*&/, ""));
};
export const clientLinkToken = (): string | null =>
  linkParams().get("link") ?? new URLSearchParams(window.location.search).get("token");

/** The reply surface GET /api/client-reply returns to a link holder — question only, never figures. */
export type ReplySurface = {
  firm: { name: string };
  client: { id: string; name: string; contact: string };
  case: { id: string; title: string; question: { text: string; why?: string } | null; due: string | null };
  expires: string;
};

type State = { kind: "loading" } | { kind: "ok"; s: ReplySurface } | { kind: "bad"; why: string };

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The page's front door: a signed link in the fragment resolves to exactly the case it claims — the reply
 * then binds to that case, never to whatever question happens to be first in the bundled list. An unsigned
 * visit keeps the bundled multi-case view. */
export function ClientEntry(props: { cases: Case[]; taxPot?: TaxPotData | null; catches?: Catch[] }) {
  const [signed, setSigned] = useState(false);
  useEffect(() => { setSigned(!!clientLinkToken()); }, []);
  return signed ? <ClientLinkResolve /> : <ClientView {...props} />;
}

function ReplyView({ s }: { s: ReplySurface }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ ok: boolean; text: string } | null>(null);
  const firmName = s.firm.name || FIRM;
  const ask = s.case.question?.text ?? s.case.title;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const token = clientLinkToken();
    if (!token || !reply.trim() || busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/client-reply", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ item: `question:${s.case.id}`, note: reply.trim() }),
      });
      const j = (await r.json().catch(() => ({}))) as { persisted?: boolean; error?: string };
      setSaved(j.persisted
        ? { ok: true, text: `Saved for ${firmName}'s team.` }
        : { ok: false, text: `Not saved: your answer hasn't reached ${firmName}'s team yet.` });
    } catch {
      setSaved({ ok: false, text: `Not saved: we couldn't reach ${firmName}. Please try again.` });
    }
    setBusy(false);
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-ground">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col sm:border-x sm:border-line">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-ground px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card border border-line bg-paper text-body font-semibold text-green">
            {firmName[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-lg font-semibold leading-tight text-ink">{firmName}</p>
            <p className="truncate text-caption text-muted">For {s.client.name}</p>
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-3 px-4 py-4">
          <article className="rounded-card rounded-tl-pill border border-line bg-paper px-4 py-4">
            <p className="mb-2 text-caption font-medium text-ink">One question for you</p>
            <h1 className="text-body-lg font-medium leading-snug text-ink">{ask}</h1>
            {s.case.question?.why && <p className="mt-2 text-body leading-relaxed text-muted">{s.case.question.why}</p>}
            {s.case.due && <p className="mt-2 text-caption text-muted">Reply by <span className="num">{fmtDate(s.case.due)}</span></p>}
          </article>
        </main>
        <footer className="sticky bottom-0 z-10 border-t border-line bg-ground px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {REVIEWER_TEL && (
            <a href={REVIEWER_TEL} role="button" className="btn-light min-h-12! w-full text-body-lg">{`Call ${firmName}`}</a>
          )}
          <form onSubmit={send} className="pb-2 pt-2">
            <label htmlFor="client-reply" className="block text-caption text-muted">Your answer</label>
            <textarea id="client-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={3}
              className="mt-1 w-full rounded-card border border-line bg-paper p-3 text-body-lg text-ink" />
            <button type="submit" disabled={busy || !reply.trim()}
              className="mt-1 inline-flex min-h-[44px] items-center bg-transparent px-1 text-body font-medium text-ink underline underline-offset-4 disabled:text-muted">
              {busy ? "Sending…" : `Send to ${firmName}`}
            </button>
            {saved && <p role="status" className={`mt-2 text-body ${saved.ok ? "text-green" : "text-alert"}`}>{saved.text}</p>}
          </form>
        </footer>
      </div>
    </div>
  );
}

export default function ClientLinkResolve() {
  const [s, setS] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let on = true;
    const token = clientLinkToken();
    if (!token) {
      setS({ kind: "bad", why: "This page needs the link the firm sent you — it carries a signed token in the address." });
      return;
    }
    fetch("/api/client-reply", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async (r) => {
        if (!on) return;
        if (r.ok) {
          const j = (await r.json()) as Partial<ReplySurface>;
          setS(j.case?.id ? { kind: "ok", s: j as ReplySurface } : { kind: "bad", why: `The link opened nothing — check with ${REVIEWER} before trying again.` });
        } else {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          setS({ kind: "bad", why: j.error === "link has expired" ? "This link has expired. Ask the firm to send a fresh one." : "This link doesn't open a case — check it was copied in full, or ask the firm for a fresh one." });
        }
      })
      .catch(() => on && setS({ kind: "bad", why: `We couldn't reach ${FIRM}. Check your connection and open the link again.` }));
    return () => { on = false; };
  }, []);

  if (s.kind === "ok") return <ReplyView s={s.s} />;
  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-ground px-4">
      <main className="w-full max-w-[430px] rounded-card border border-line bg-paper px-4 py-6 text-center">
        {s.kind === "loading" ? (
          <p className="text-body-lg text-muted">Opening your link…</p>
        ) : (
          <>
            <h1 className="display-title text-title text-ink">This link didn&apos;t open</h1>
            <p className="mt-2 text-body text-muted">{s.why}</p>
            {REVIEWER_TEL ? (
              <a href={REVIEWER_TEL} className="btn-light mt-4 inline-flex min-h-12 w-full items-center justify-center text-body-lg">{`Call ${REVIEWER}`}</a>
            ) : (
              <p className="mt-4 text-body text-muted">Reply to the message this link came in on, and ask the firm to send a fresh one.</p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
