"use client";

// A signed client reply link (#533) points at /client/<id>#case=<id>&link=<token>. The token sits in the
// fragment, so the server never sees it: this shell reads it in the browser, asks /api/client-reply for the
// one case the link claims, and renders the client's messaging view. No valid link, no case — the page never
// falls back to bundled or private data.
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

type State = { kind: "loading" } | { kind: "ok"; kase: Case } | { kind: "bad"; why: string };

/** The page's front door: a signed link in the fragment resolves to exactly the case it claims — the reply
 * then binds to that case, never to whatever question happens to be first in the bundled list. An unsigned
 * visit keeps the bundled multi-case view. */
export function ClientEntry(props: { cases: Case[]; taxPot?: TaxPotData | null; catches?: Catch[] }) {
  const [signed, setSigned] = useState(false);
  useEffect(() => { setSigned(!!clientLinkToken()); }, []);
  return signed ? <ClientLinkResolve /> : <ClientView {...props} />;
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
          const j = (await r.json()) as { case?: Case };
          setS(j.case ? { kind: "ok", kase: j.case } : { kind: "bad", why: `The link opened nothing — check with ${REVIEWER} before trying again.` });
        } else {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          setS({ kind: "bad", why: j.error === "link has expired" ? "This link has expired. Ask the firm to send a fresh one." : "This link doesn't open a case — check it was copied in full, or ask the firm for a fresh one." });
        }
      })
      .catch(() => on && setS({ kind: "bad", why: `We couldn't reach ${FIRM}. Check your connection and open the link again.` }));
    return () => { on = false; };
  }, []);

  if (s.kind === "ok") return <ClientView cases={[s.kase]} />;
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
