"use client";

import { useEffect, useState } from "react";
import type { Deal, Source } from "../lib/deal";

type Open = (d: { title: string; sources: Source[] }) => void;
type Item = { status: string; asked?: { who: string; when: string } };

const REPO = "https://github.com/PersiaF04/larkhall-deal-check/blob/main/data/pack/";
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
// Scroll to the first target that is visible (the Z1 sign-off card is hidden below lg).
const go = (...ids: string[]) => (e: React.MouseEvent) => {
  e.preventDefault();
  ids.map((id) => document.getElementById(id)).find((el) => el?.offsetParent)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
};

// ReviewScreen switches tab on hashchange; re-fire it when "#receipts" is already in the URL.
const toReceipts = (e: React.MouseEvent) => {
  e.preventDefault();
  if (window.location.hash === "#receipts") window.dispatchEvent(new HashChangeEvent("hashchange"));
  else window.location.hash = "receipts";
};

// The deal arrives as a chat: Maya's WhatsApp line + the forwarded Steamline email; the agent run and alerts below are the reply.
export default function ChatTrigger({ deal, open }: { deal: Deal; open: Open }) {
  const [missing, setMissing] = useState<Item[] | null>(null);
  useEffect(() => {
    fetch("/data/receipts.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { items?: Item[] }) => setMissing((j.items ?? []).filter((i) => i.status === "missing")))
      .catch(() => setMissing(null));
  }, []);

  const t = deal.trigger;
  const a = deal.alerts[0];
  const imported = (deal as Deal & { inbox?: { imported: unknown[] } }).inbox?.imported.length;
  const tom = missing?.[0]?.asked;
  const waits = [
    { from: "Fiona", arrow: "←", to: "Maya", what: "answer on the Steamline deal", pill: "pending", meta: `reply by ${day(deal.offer.reply_by)}`, href: "sec-Z1", alt: "sec-B1" },
    a && { from: "Fiona", arrow: "→", to: "Bluebell", what: `phone call owed (${String(a.known_phone ?? "known number")})`, pill: "held", meta: `${a.invoice ?? ""} due ${a.due ? day(String(a.due)) : "—"}`, href: "sec-A0" },
    missing && missing.length > 0 && { from: tom?.who ?? "Accountant", arrow: "→", to: "Fiona", what: `${missing.length} missing receipts`, pill: "missing", meta: tom ? `asked ${day(tom.when)}` : "", href: "" },
  ].filter(Boolean) as { from: string; arrow: string; to: string; what: string; pill: string; meta: string; href: string; alt?: string }[];

  if (!t) return null;
  return (
    <section aria-label="Incoming request" className="on-dark card min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="card-title">Maya Fernandes · WhatsApp</h2>
        <span className="pill info">new request</span>
      </div>
      <div className="flex flex-col gap-2">
        <div className="max-w-md self-start rounded-[12px] rounded-tl-[3px] bg-[#1d2a20] px-4 py-2.5">
          <p className="text-[14px]">{t.chat_line}</p>
          {t.email && (
            <a href={REPO + t.email.file} target="_blank" rel="noreferrer"
              className="mt-2 flex min-w-0 items-center gap-2 rounded-[6px] bg-ground px-2 py-1.5 text-caption text-[#ccc] hover:text-ink">
              <span className="rounded-[3px] bg-[#f1f1f1] px-1.5 py-px font-mono text-[10px] text-black">EML</span>
              <span className="min-w-0 break-all">Fwd: Steamline supply · <span className="num">{deal.offer.kg_per_month.toLocaleString("en-GB")}</span> kg/month</span>
            </a>
          )}
          <button onClick={() => t.source && open({ title: "Maya's message", sources: [t.source] })}
            className="num mt-1 block w-full text-right text-[11px] text-muted hover:text-ink">
            {t.when ? new Date(t.when).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "Source"}
          </button>
        </div>
        <div className="max-w-md self-end rounded-[12px] rounded-tr-[3px] border border-line bg-ground px-4 py-2.5 text-[13px]">
          <div className="mb-1 text-xs font-medium text-green">Deal check agent → Fiona <span className="font-normal text-muted">(not sent to Maya)</span></div>
          <p>
            Read {imported ?? "the"} files and the offer.{" "}
            {a && <><a href="#sec-A0" onClick={go("sec-A0")} className="font-semibold text-alert underline decoration-dotted underline-offset-2">{a.amount?.display} payment held</a>; </>}
            verdict: {deal.verdict.headline ?? deal.verdict.answer}.{" "}
            <a href="#agent-run" onClick={go("agent-run")} className="text-green underline decoration-dotted underline-offset-2">See the run ↓</a>
          </p>
        </div>
      </div>
      {waits.length > 0 && (
        <ul aria-label="Who is waiting on what" className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          {waits.map((w) => (
            <li key={w.to + w.what}>
              <a href={w.href ? `#${w.href}` : "#receipts"} onClick={w.href ? go(w.href, ...(w.alt ? [w.alt] : [])) : toReceipts}
                className="flex items-center gap-2 rounded-[6px] border border-line bg-ground px-2.5 py-1.5 text-[12px] hover:border-[#555]">
                <span className="font-semibold">{w.from} <span className="text-muted">{w.arrow}</span> {w.to}</span>
                <span className={`pill ${w.pill}`}>{w.what}</span>
                {w.meta && <span className="num text-[11px] text-muted">{w.meta}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
