"use client";

// Ctrl+K / Cmd+K palette: jump to any figure, receipt, alert, flag or section, or run a deal action.
// Entries come from the loaded deal.json (receipts.json is fetched once, on first open). Actions call
// the same handlers as the on-screen buttons, so every decision still goes through /api/decisions.
import { useEffect, useMemo, useRef, useState } from "react";

import type { Deal, Figure, Source } from "../lib/deal";

type Tab = "deal" | "receipts";
type Open = (d: { title: string; sources: Source[]; how?: string; display?: string }) => void;
// `commit` entries record a decision, so they only run when asked for by name (see `list`).
type Entry = { id: string; kind: string; label: string; hint?: string; disabled?: boolean; commit?: boolean; run: () => void };
type Receipt = { id: string; supplier: string; date: string; status: string; amount: Figure };
type Props = { deal: Deal; open: Open; closeDrawer: () => void; setTab: (t: Tab) => void; decide: (action: string, item?: string) => unknown; busy: boolean };

const SECTIONS: [string, string][] = [
  ["A0", "Bank holds"], ["agent-run", "Agent run"], ["R1", "What Maya asked"], ["B1", "Verdict"],
  ["B2", "Cash forecast by scenario"], ["B3", "Key figures"], ["C1", "Flags"], ["D1", "Assumptions"],
  ["E1", "What I can't tell"], ["E2", "One question for Maya"], ["F1", "Draft reply to Maya"], ["Z1", "Sign-off"],
];

// Every query word must appear in the text, as a substring or failing that as letters in order.
// Substring and word-start hits outrank scattered letters. Returns null when a word doesn't match.
export function match(query: string, text: string): number | null {
  const t = text.toLowerCase();
  let score = 0;
  for (const w of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    const at = t.indexOf(w);
    if (at >= 0) {
      score += 100 - Math.min(at, 50) + (at === 0 || /\W/.test(t[at - 1]) ? 50 : 0);
      continue;
    }
    let i = -1, gaps = 0;
    for (const c of w) {
      const n = t.indexOf(c, i + 1);
      if (n < 0) return null;
      if (i >= 0) gaps += n - i - 1;
      i = n;
    }
    score += Math.max(1, 40 - gaps);
  }
  return score;
}

// Tab switches and the receipts fetch render asynchronously, so retry briefly until the target exists.
function reveal(id: string, then?: (el: HTMLElement) => void, block: ScrollLogicalPosition = "start", tries = 30) {
  const el = document.getElementById(id);
  if (el) { const box = el.closest("details"); if (box) box.open = true; el.scrollIntoView?.({ behavior: "smooth", block }); then?.(el); }
  else if (tries > 0) setTimeout(() => reveal(id, then, block, tries - 1), 100);
}

export default function CommandPalette({ deal, open, closeDrawer, setTab, decide, busy }: Props) {
  const [shown, setShown] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [mac, setMac] = useState(false);
  const [wide, setWide] = useState(true);
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const back = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef(() => {});

  const show = () => {
    back.current = document.activeElement as HTMLElement | null;
    setWide(window.matchMedia?.("(min-width: 64rem)").matches ?? true);
    setQ(""); setSel(0); setShown(true);
  };
  const close = () => { setShown(false); back.current?.focus?.(); };
  toggle.current = () => (shown ? close() : show());

  useEffect(() => {
    setMac(/Mac|iP(hone|ad|od)/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); toggle.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (shown) input.current?.focus();
    if (!shown || receipts) return;
    fetch("/data/receipts.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { items?: Receipt[] }) => setReceipts(j.items ?? []))
      .catch(() => setReceipts([]));
  }, [shown, receipts]);

  const entries = useMemo<Entry[]>(() => {
    const go = (tab: Tab, id: string, then?: (el: HTMLElement) => void, block?: ScrollLogicalPosition) => {
      setTab(tab);
      setTimeout(() => reveal(id, then, block), 0);
    };
    const drawer = (f: Figure) => () => open({ title: f.label, sources: f.sources, how: f.how, display: f.display });
    const act = (label: string, hint: string, run: () => void, commit = false): Entry => ({ id: `act:${label}`, kind: "Action", label, hint, run, commit, disabled: commit && busy });
    return [
      ...(deal.scenarios?.length ? [act("Ask via voice", "What if · D1", () => go("deal", "voice-ask", (el) => el.focus({ preventScroll: true }), "center"))] : []),
      act("Switch to Receipts", "Tab", () => setTab("receipts")),
      act("Switch to Deal check", "Tab", () => setTab("deal")),
      // Sign-off (Z1) is a desktop panel; on smaller screens its buttons are the bottom bar.
      ...SECTIONS.filter(([code]) => wide || code !== "Z1").map(([code, title]): Entry => {
        const id = code.length === 2 ? `sec-${code}` : code;
        return { id: `sec:${code}`, kind: "Section", label: title, hint: code.length === 2 ? code : undefined, run: () => go("deal", id) };
      }),
      ...deal.alerts.map((a): Entry => ({ id: `alert:${a.id}`, kind: "Alert", label: a.title, hint: a.amount?.display, run: () => go("deal", "sec-A0", () => open({ title: a.title, sources: a.sources ?? [] })) })),
      ...deal.alerts.flatMap((a) => (a.amount ? [{ id: `fig:A0:${a.amount.id}`, kind: "Figure", label: a.amount.label, hint: a.amount.display, run: () => go("deal", "sec-A0", drawer(a.amount!)) }] : [])),
      ...deal.figures.map((f): Entry => ({ id: `fig:${f.id}`, kind: "Figure", label: f.label, hint: f.display, run: () => go("deal", "sec-B3", drawer(f)) })),
      ...(deal.flags ?? []).map((f): Entry => ({ id: `flag:${f.id}`, kind: "Flag", label: f.title, hint: "C1", run: () => go("deal", "sec-C1", () => open({ title: f.title, sources: f.sources ?? [] })) })),
      ...(receipts ?? []).map((r): Entry => ({ id: `receipt:${r.id}`, kind: "Receipt", label: `${r.supplier} · ${r.date}`, hint: `${r.amount.display} · ${r.status}`, run: () => go("receipts", `receipt-${r.id}`, drawer(r.amount)) })),
      act("Approve deal", "Sign-off · Z1", () => { setTab("deal"); decide("approve"); }, true),
      ...deal.alerts.map((a) =>
        act(deal.alerts.length > 1 ? `Hold payment: ${a.title}` : "Hold payment", `Keep payment held · ${a.amount?.display ?? "A0"}`, () => { setTab("deal"); decide("hold", `alert:${a.id}`); }, true)),
    ];
  }, [deal, receipts, busy, wide, open, setTab, decide]);

  const list = useMemo(() => {
    // Decisions sit last when browsing, and a search only lists one when the query starts with its verb
    // ("approve", "hold"), so Enter on an empty or loose query ("deal") can never record a decision.
    const first = q.trim().toLowerCase().split(/\s+/)[0];
    if (!first) return entries;
    return entries
      .filter((e) => !e.commit || e.label.toLowerCase().startsWith(first))
      .map((e) => ({ e, s: match(q, `${e.label} ${e.kind} ${e.hint ?? ""}`) }))
      .filter((x): x is { e: Entry; s: number } => x.s !== null)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.e);
  }, [entries, q]);

  // Keep the active option inside the list when results shrink (e.g. receipts arriving re-rank them).
  useEffect(() => { if (sel >= list.length) setSel(Math.max(0, list.length - 1)); }, [list.length, sel]);
  useEffect(() => { document.getElementById(`cmdk-${sel}`)?.scrollIntoView?.({ block: "nearest" }); }, [sel]);

  const pick = (e: Entry) => { if (e.disabled) return; close(); closeDrawer(); e.run(); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = list.length;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); if (n) setSel((s) => (s + 1) % n); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (n) setSel((s) => (s - 1 + n) % n); }
    else if (e.key === "Home") { e.preventDefault(); setSel(0); }
    else if (e.key === "End") { e.preventDefault(); if (n) setSel(n - 1); }
    else if (e.key === "Enter") { e.preventDefault(); if (list[sel]) pick(list[sel]); }
    else if (e.key === "Tab") e.preventDefault(); // the input is the only stop: focus stays trapped while open

  };

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
        title="Jump to a figure, receipt or action. Press ? for every shortcut."
        className="ml-auto self-center rounded-[12px] border border-line px-2.5 py-1 text-[12px] text-muted transition-colors duration-150 hover:text-ink max-md:min-h-11">
        <span className="md:sr-only">Jump to…</span><kbd className="font-sans max-md:hidden">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      {shown && (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/45 px-4 pt-[12vh]" onMouseDown={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="cmdk-label" onMouseDown={(e) => { e.stopPropagation(); if (e.target !== input.current) e.preventDefault(); }}
            className="on-dark w-full max-w-[560px] overflow-hidden rounded-[8px] border border-[var(--color-edge-2)]">
            <label id="cmdk-label" htmlFor="cmdk-input" className="sr-only">Jump to a figure, receipt, alert, flag or section, or run an action</label>
            <input id="cmdk-input" ref={input} role="combobox" aria-expanded={list.length > 0} aria-controls="cmdk-list" aria-autocomplete="list"
              aria-activedescendant={list[sel] ? `cmdk-${sel}` : undefined} autoComplete="off" spellCheck={false}
              value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKeyDown}
              placeholder="Search or run an action…"
              className="w-full border-b border-line bg-transparent px-4 py-3 text-[15px] text-ink outline-none placeholder:text-[#666] max-md:text-base" />
            <ul id="cmdk-list" role="listbox" aria-label="Results" onMouseDown={(e) => e.preventDefault()} className="max-h-[50vh] overflow-y-auto py-1">
              {list.map((e, i) => (
                <li key={e.id} id={`cmdk-${i}`} role="option" aria-selected={i === sel} aria-disabled={e.disabled || undefined}
                  onMouseMove={() => setSel(i)} onClick={() => pick(e)}
                  className={`flex cursor-pointer items-baseline gap-3 px-4 py-2 text-[13px] max-md:min-h-11 max-md:text-sm ${i === sel ? "bg-green-soft text-ink" : "text-[#ccc]"} ${e.disabled ? "opacity-50" : ""}`}>
                  <span className="w-16 shrink-0 font-mono text-[10px] uppercase text-muted">{e.kind}</span>
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  {e.hint && <span className="num max-w-[40%] truncate text-[11px] text-muted">{e.hint}</span>}
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-3 text-sm text-muted">No matches.</li>}
            </ul>
            <p role="status" className="sr-only">{list.length ? `${list.length} results` : "No matches"}</p>
          </div>
        </div>
      )}
    </>
  );
}
