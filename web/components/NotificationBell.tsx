"use client";

// Bell in the workspace chrome. Every item comes from real data: deal.json alerts, receipts.json
// "missing" items, and this tab's /api/hold and /api/decisions responses (lib/notifications).
// Read/unread is session-scoped (sessionStorage), not saved anywhere durable.
import { useEffect, useRef, useState } from "react";

import type { Deal } from "../lib/deal";
import { NOTIFY_EVENT, readEvents, type StoredEvent } from "../lib/notifications";

type Receipt = { id: string; supplier: string; status: string; amount: { display: string } };
type Note = { key: string; tone: "ok" | "pending" | "missing" | "held"; title: string; detail: string; href: string; when?: string; quiet?: boolean };

const READ = "larkhall.notifications.read";
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const getJson = <T,>(url: string): Promise<T | null> =>
  fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export function buildNotes(deal: Deal | null, receipts: Receipt[] | null, events: StoredEvent[]): Note[] {
  const notes: Note[] = [];
  const decisions = events.flatMap((e) => (e.kind === "decision" ? [e] : []));
  for (const a of deal?.alerts ?? []) {
    const d = decisions.find((e) => e.item === `alert:${a.id}`);
    notes.push(d
      ? { key: `alert:${a.id}`, tone: "ok", title: `Resolved: ${a.title}`, detail: `Fiona chose ${d.action} · ${d.saved}`, href: "/#sec-A0", when: time(d.at), quiet: true }
      : { key: `alert:${a.id}`, tone: "held", title: a.title, detail: `${a.amount ? `${a.amount.display} payment held. ` : ""}Unresolved until Fiona decides.`, href: "/#sec-A0" });
  }
  const missing = (receipts ?? []).filter((r) => r.status === "missing");
  if (missing.length)
    notes.push({ key: `receipts:missing:${missing.map((r) => r.id).join(",")}`, tone: "missing", href: "/#receipts",
      title: `${missing.length} receipt${missing.length === 1 ? "" : "s"} missing`, detail: missing.map((r) => `${r.supplier} ${r.amount.display}`).join(" · ") });
  const label = (item: string) => {
    if (item === "deal") return "Steamline deal";
    if (item.startsWith("alert:")) return "bank-change alert";
    const r = receipts?.find((x) => `receipt:${x.id}` === item);
    return r ? `receipt, ${r.supplier}` : item;
  };
  for (const e of events)
    notes.push(e.kind === "hold"
      ? { key: e.key, tone: e.logged ? "ok" : "missing", href: "/#sec-A0", when: time(e.at),
          title: e.logged ? `n8n logged the payment hold${e.id != null ? ` #${e.id}` : ""}` : "n8n did not confirm the payment hold",
          detail: e.logged ? "Confirmed by the /api/hold response" : e.error ?? "No confirmation" }
      : { key: e.key, tone: e.saved.startsWith("Saved") ? "ok" : "pending", when: time(e.at), detail: e.saved,
          title: `${e.action[0].toUpperCase()}${e.action.slice(1)}: ${label(e.item)}`,
          href: e.item.startsWith("receipt:") ? "/#receipts" : e.item.startsWith("alert:") ? "/#sec-A0" : "/#sec-Z2" });
  return notes;
}

export default function NotificationBell({ align = "right" }: { align?: "left" | "right" }) {
  const [deal, setDeal] = useState<Deal | null>(null);
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getJson<Deal>("/data/deal.json").then(setDeal);
    getJson<{ items: Receipt[] }>("/data/receipts.json").then((j) => setReceipts(j?.items ?? null));
    const sync = () => {
      setEvents(readEvents());
      try { setRead(JSON.parse(sessionStorage.getItem(READ) ?? "[]")); } catch {}
    };
    sync();
    window.addEventListener(NOTIFY_EVENT, sync);
    return () => window.removeEventListener(NOTIFY_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const notes = buildNotes(deal, receipts, events);
  const unread = notes.filter((n) => !n.quiet && !read.includes(n.key)).length;
  const markRead = (keys: string[]) => {
    try { sessionStorage.setItem(READ, JSON.stringify([...new Set([...read, ...keys])])); } catch {}
    window.dispatchEvent(new Event(NOTIFY_EVENT));
  };
  const go = (n: Note) => {
    markRead([n.key]);
    setOpen(false);
    // Same hash twice fires no hashchange; re-dispatch so CaseView still switches tab and scrolls.
    if (window.location.hash === "#" + n.href.split("#")[1]) window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" aria-label={`Notifications, ${unread} unread`}
        className="relative flex h-8 w-8 items-center justify-center rounded-[5px] border border-shell-rule text-shell-muted transition-colors duration-150 hover:text-shell-ink max-lg:h-11 max-lg:w-11">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="num absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-amber px-1 text-center text-[10px] font-semibold leading-4 text-[#241900]">{unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications"
          className={`on-dark absolute top-full z-40 mt-2 w-[22rem] rounded-[8px] border border-[#333] shadow-xl max-lg:fixed max-lg:inset-x-3 max-lg:top-16 max-lg:mt-0 max-lg:w-auto ${align === "left" ? "left-0" : "right-0"}`}>
          <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2.5">
            <span className="text-[13px] font-semibold">Notifications</span>
            {unread > 0 && <button onClick={() => markRead(notes.map((n) => n.key))} className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline">Mark all read</button>}
          </div>
          {notes.length === 0 ? (
            <p className="px-3.5 py-4 text-[13px] text-muted">Nothing needs you: no open alerts in deal.json, no missing receipts, no holds or decisions this session.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">
              {notes.map((n) => (
                <li key={n.key}>
                  <a href={"/cases/larkhall-deal-check" + n.href.slice(1)} onClick={() => go(n)} className="flex gap-2.5 border-b border-line px-3.5 py-2.5 text-left hover:bg-ground">
                    <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${n.quiet || read.includes(n.key) ? "bg-transparent" : "bg-amber"}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-medium">{n.title}</span>
                        {n.when && <span className="num shrink-0 text-[11px] text-muted">{n.when}</span>}
                      </span>
                      <span className={`pill ${n.tone} mt-1 whitespace-normal`}>{n.detail}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="px-3.5 py-2 font-mono text-[10px] text-muted">Session-scoped: read state and this session&apos;s events live in this tab only.</p>
        </div>
      )}
    </div>
  );
}
