"use client";

// Workspace chrome ported from Karthik's static design (was web/public/workspace.html):
// a black shell with a sticky sidebar and a grey working panel that holds the page.
// Below lg the sidebar becomes a top bar with a drawer menu.
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { CASES, caseById } from "../lib/cases";
import { NOTIFY_EVENT, readEvents } from "../lib/notifications";

type Item = { label: string; href: string; icon: React.ReactNode; count?: number };

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[15px] w-[15px] shrink-0" aria-hidden="true">{d}</svg>
);
const ICON = {
  queue: svg(<><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></>),
  clients: svg(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>),
  holds: svg(<><path d="M12 3l9 16H3L12 3z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="16" x2="12.01" y2="16" /></>),
  verdict: svg(<path d="M20 6L9 17l-5-5" />),
  figures: svg(<><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></>),
  reply: svg(<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5z" />),
  channels: svg(<><rect x="7" y="2" width="10" height="20" rx="2" /><line x1="11" y1="18" x2="13" y2="18" /></>),
};

const Brand = () => (
  <a href="/" className="flex items-center gap-2">
    <svg width="16" height="13" viewBox="0 0 16 13" fill="none" aria-hidden="true">
      <path d="M1 12L5.5 1.5L8.5 7.5L11.5 2.5L15 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="font-display text-sm font-bold">Countersign</span>
    <span className="text-xs text-shell-muted">Review desk</span>
  </a>
);

// Alerts on this case that no decision in this tab has resolved yet: the only "needs you" count.
function useOpenAlerts(ids: string[]) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setDone(readEvents().flatMap((e) => (e.kind === "decision" ? [e.item] : [])));
    sync();
    window.addEventListener(NOTIFY_EVENT, sync);
    return () => window.removeEventListener(NOTIFY_EVENT, sync);
  }, []);
  return ids.filter((id) => !done.includes(`alert:${id}`)).length;
}

// A case page lists its sections; anchors follow the review screen's section ids.
function caseSections(id: string, open: number): Item[] {
  const c = caseById(id);
  if (!c) return [];
  return [
    ...(c.alerts.length ? [{ label: "Bank holds", href: "#sec-A0", icon: ICON.holds, count: open }] : []),
    { label: "Verdict", href: "#sec-B1", icon: ICON.verdict },
    ...(c.figures.length ? [{ label: "Key figures", href: "#sec-B3", icon: ICON.figures }] : []),
    { label: "Draft reply", href: "#sec-F1", icon: ICON.reply },
  ];
}

function Link({ it, current, onPick }: { it: Item; current?: boolean; onPick?: () => void }) {
  return (
    <li>
      <a href={it.href} onClick={onPick} aria-current={current ? "page" : undefined}
        className={`flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 hover:bg-shell-surface hover:text-shell-ink max-lg:min-h-11 ${current ? "bg-shell-surface text-shell-ink" : "text-shell-muted"}`}>
        {it.icon}
        <span className="min-w-0">{it.label}</span>
        {!!it.count && <span className="num ml-auto rounded-full bg-amber px-2 text-[11px] font-semibold leading-5 text-[#241900]"><span className="sr-only">, needs you: </span>{it.count}</span>}
      </a>
    </li>
  );
}

function Nav({ onPick }: { onPick?: () => void }) {
  const path = usePathname() ?? "/";
  const caseId = path.match(/^\/cases\/([^/]+)/)?.[1] ?? "";
  const open = useOpenAlerts(caseById(caseId)?.alerts.map((a) => a.id) ?? []);
  const sections = caseSections(caseId, open);
  const held = CASES.filter((c) => c.status === "on-hold").length;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-1">
        <Link it={{ label: "Review queue", href: "/", icon: ICON.queue, count: held }} current={path === "/"} onPick={onPick} />
        <Link it={{ label: "Clients", href: "/clients", icon: ICON.clients }} current={path.startsWith("/clients")} onPick={onPick} />
      </ul>
      {sections.length > 0 && (
        <div>
          <div id={onPick ? "ws-case-m" : "ws-case"} className="px-3 pb-1 text-xs text-shell-muted">Case file</div>
          <ul aria-labelledby={onPick ? "ws-case-m" : "ws-case"} className="flex flex-col gap-1">
            {sections.map((it) => <Link key={it.href} it={it} onPick={onPick} />)}
          </ul>
        </div>
      )}
      <ul className="flex flex-col gap-1 border-t border-shell-rule pt-4">
        <Link it={{ label: "Channels", href: "/channels", icon: ICON.channels }} current={path === "/channels"} onPick={onPick} />
      </ul>
    </div>
  );
}

export default function Workspace({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="min-h-screen bg-shell lg:p-3">
      <div className="mx-auto max-w-[1520px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-3">
        {/* Phone and tablet: top bar with a drawer menu. */}
        <header className="sticky top-0 z-20 border-b border-shell-rule bg-shell text-shell-ink lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Brand />
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="ws-menu"
              className="min-h-11 rounded-[12px] border border-shell-rule px-4 text-xs font-medium">
              {menu ? "Close" : "Menu"}
            </button>
          </div>
          {menu && (
            <nav id="ws-menu" aria-label="Workspace navigation" className="max-h-[calc(100vh-72px)] overflow-y-auto px-3 pb-4">
              <Nav onPick={() => setMenu(false)} />
            </nav>
          )}
        </header>

        {/* Desktop: sticky sidebar. */}
        <aside aria-label="Workspace navigation"
          className="sticky top-3 hidden h-[calc(100vh-24px)] flex-col overflow-y-auto rounded-[10px] border border-shell-rule bg-[#0a0c0f] px-3 py-4 text-shell-ink lg:flex">
          <div className="mb-4 border-b border-shell-rule px-2 pb-4"><Brand /></div>
          <Nav />
        </aside>

        <div className="min-w-0 overflow-x-clip bg-workspace lg:rounded-[5px]">{children}</div>
      </div>
    </div>
  );
}
