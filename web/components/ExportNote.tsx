"use client";

import { useEffect, useRef, useState } from "react";
import type { Deal } from "../lib/deal";
import { fromDeal } from "../lib/cases";
import { FIRM, REVIEWER } from "../lib/firm";

export type Decision = { item: string; action: string; at: string; saved: string };

const money = (p: number) => (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 });
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dates = (t: string) => t.replace(/\d{4}-\d{2}-\d{2}/g, day);
const said = (d?: Decision) => (d ? `${d.action} at ${d.at} (${d.saved})` : "none recorded yet");

// Plain-text note the reviewer can hand to the client or put on file. Built from deal.json and this session's decisions.
export function composeNote(deal: Deal, decided: Decision[], now = new Date()): string {
  const { client } = fromDeal(deal);
  const o = deal.offer;
  const low = deal.series.low_point;
  const lowCase = { without_deal: "without the deal", with_deal: `with the deal on ${o.payment_days}-day terms`, with_deal_30: "with the deal on 30-day terms" }[low.series] ?? low.series;
  const holds = deal.alerts.filter((a) => a.amount).map((a) => {
    const phone = typeof a.known_phone === "string" ? ` (${a.known_phone})` : "";
    const due = typeof a.due === "string" ? ` due ${day(a.due)}` : "";
    return [
      `- ${a.title}`,
      `  ${a.invoice ?? a.amount!.label}: ${a.amount!.display}${due}. Payment held: ${a.payment_held ? "yes" : "no"}.`,
      a.action && `  Action: ${a.action}${phone}.`,
      `  Reviewer decision: ${said(decided.find((d) => d.item === `alert:${a.id}`))}`,
    ].filter(Boolean).join("\n");
  });
  const q = deal.question_for_maya;
  return [
    `Deal check: ${client.name}`,
    `Prepared for ${client.contact} by ${REVIEWER}, ${FIRM}. Exported ${now.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.`,
    `Offer: ${o.kg_per_month.toLocaleString("en-GB")} kg/month for ${o.months} months from ${day(o.start)}, paid in ${o.payment_days} days${o.price_fixed ? ", price fixed" : ""}. Reply by ${day(o.reply_by)}.`,
    `VERDICT\n${dates(deal.verdict.headline ?? deal.verdict.answer)}\n${deal.verdict.conditions.map((c) => `- ${dates(c)}`).join("\n")}`,
    holds.length ? `PAYMENT HOLD\n${holds.join("\n")}` : "",
    `LOWEST BALANCE\n${money(low.pence)} on ${day(low.date)}, ${lowCase}.`,
    q ? `QUESTION FOR CLIENT\n${q.text}\nWhy: ${q.why}` : "",
    `DECISION\nDeal: ${said(decided.find((d) => d.item === "deal"))}`,
  ].filter(Boolean).join("\n\n") + "\n";
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok;
  }
}

export default function ExportNote({ deal, decided }: { deal: Deal; decided: Decision[] }) {
  const [status, setStatus] = useState<"" | "copied" | "failed">("");
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 4000);
    return () => clearTimeout(t);
  }, [status]);

  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } }
      else if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([composeNote(deal, decided)], { type: "text/markdown;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `deal-note-${new Date().toISOString().slice(0, 10)}.md` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const run = async (act: () => void | Promise<void>) => { setOpen(false); trigger.current?.focus(); await act(); };
  const item = "block min-h-11 w-full rounded-[8px] px-3 py-2 text-left text-body text-ink hover:bg-ground focus-visible:bg-ground";

  return (
    <div ref={box} onBlur={(e) => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false); }} className="relative flex items-center gap-2">
      <span role="status" aria-live="polite" className={`pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap text-caption ${status === "failed" ? "text-alert" : "text-muted"}`}>
        {status === "copied" ? "Copied" : status === "failed" ? "Copy failed: use Download .md" : ""}
      </span>
      <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="note-actions" aria-label="Note actions" className="btn-ghost min-w-11 px-2!">…</button>
      {open && (
        <div id="note-actions" className="on-dark absolute right-0 top-full z-40 mt-1 w-40 rounded-[12px] border border-line p-1 shadow-xl">
          <button type="button" autoFocus onClick={() => run(async () => setStatus((await copy(composeNote(deal, decided))) ? "copied" : "failed"))} className={item}>Copy note</button>
          <button type="button" onClick={() => run(download)} className={item}>Download .md</button>
        </div>
      )}
    </div>
  );
}
