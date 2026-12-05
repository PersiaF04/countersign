"use client";

import { useEffect, useState } from "react";
import type { Deal } from "../lib/deal";

export type Decision = { item: string; action: string; at: string; saved: string };

const money = (p: number) => (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 });
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dates = (t: string) => t.replace(/\d{4}-\d{2}-\d{2}/g, day);
const said = (d?: Decision) => (d ? `${d.action} at ${d.at} (${d.saved})` : "none recorded yet");

// Plain-text note Fiona can hand to Maya or put on file. Built from deal.json and this session's decisions.
export function composeNote(deal: Deal, decided: Decision[], now = new Date()): string {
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
      `  Fiona's decision: ${said(decided.find((d) => d.item === `alert:${a.id}`))}`,
    ].filter(Boolean).join("\n");
  });
  const q = deal.question_for_maya;
  return [
    `Steamline deal check: Larkhall Coffee Roasters`,
    `Prepared for Maya by Fiona, Keane & Keith. Exported ${now.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.`,
    `Offer: ${o.kg_per_month.toLocaleString("en-GB")} kg/month for ${o.months} months from ${day(o.start)}, paid in ${o.payment_days} days${o.price_fixed ? ", price fixed" : ""}. Reply by ${day(o.reply_by)}.`,
    `VERDICT\n${dates(deal.verdict.headline ?? deal.verdict.answer)}\n${deal.verdict.conditions.map((c) => `- ${dates(c)}`).join("\n")}`,
    holds.length ? `PAYMENT HOLD\n${holds.join("\n")}` : "",
    `LOWEST BALANCE\n${money(low.pence)} on ${day(low.date)}, ${lowCase}.`,
    q ? `QUESTION FOR MAYA\n${q.text}\nWhy: ${q.why}` : "",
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

  const download = () => {
    const url = URL.createObjectURL(new Blob([composeNote(deal, decided)], { type: "text/markdown;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `steamline-deal-note-${new Date().toISOString().slice(0, 10)}.md` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={async () => setStatus((await copy(composeNote(deal, decided))) ? "copied" : "failed")} className="btn-light">Copy note</button>
      <button type="button" onClick={download} className="btn-ghost">Download .md</button>
      <span role="status" aria-live="polite" className={`text-xs ${status === "failed" ? "text-alert" : "text-muted"}`}>
        {status === "copied" ? "Copied" : status === "failed" ? "Copy failed: use Download .md" : ""}
      </span>
    </div>
  );
}
