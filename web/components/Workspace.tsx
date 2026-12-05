"use client";

// Workspace chrome ported from Karthik's static design (was web/public/workspace.html):
// a black shell with a sticky sidebar and a grey working panel that holds the review screen.
// Below lg the sidebar becomes a top bar with a drawer menu.
import { usePathname } from "next/navigation";
import { useState } from "react";

import NotificationBell from "./NotificationBell";

type Item = { label: string; href: string; code?: string; alert?: boolean; icon: React.ReactNode };

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[15px] w-[15px] shrink-0" aria-hidden="true">{d}</svg>
);

const DEAL = "/cases/larkhall-deal-check";

const ITEMS: Item[] = [
  { label: "Deal check", href: `${DEAL}#sec-B1`, code: "B1", icon: svg(<><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="M9 21V9" /></>) },
  { label: "Bank holds", href: `${DEAL}#sec-A0`, code: "A0", alert: true, icon: svg(<><path d="M12 3l9 16H3L12 3z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="16" x2="12.01" y2="16" /></>) },
  { label: "Assumptions", href: `${DEAL}#sec-D1`, code: "D1", icon: svg(<><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></>) },
  { label: "Receipts", href: `${DEAL}#receipts`, icon: svg(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></>) },
  { label: "WhatsApp bot", href: `${DEAL}#sec-R1`, code: "R1", icon: svg(<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5z" />) },
  { label: "Channels", href: "/channels", icon: svg(<><rect x="7" y="2" width="10" height="20" rx="2" /><line x1="11" y1="18" x2="13" y2="18" /></>) },
];

const Brand = () => (
  <div className="flex items-center gap-2">
    <svg width="16" height="13" viewBox="0 0 16 13" fill="none" aria-hidden="true">
      <path d="M1 12L5.5 1.5L8.5 7.5L11.5 2.5L15 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="font-display text-[11px] font-bold tracking-[1.2px]">LARKHALL</span>
    <span className="font-mono text-[10px] text-shell-muted">deal check</span>
  </div>
);

// Same engine, another client: each client opens its own page.
const CLIENTS = [
  { label: "Larkhall", href: DEAL, who: "Maya Fernandes", firm: "Larkhall Coffee Roasters" },
  { label: "Hughes Build & Renovate", href: "/cases/hughes-cis-check", who: "Sam Hughes", firm: "Hughes Build & Renovate" },
];
const useClient = () => {
  const path = usePathname();
  return CLIENTS.find((c) => path?.startsWith(c.href)) ?? CLIENTS[0];
};

function Clients({ onPick }: { onPick?: () => void }) {
  const client = useClient();
  const active = usePathname() === "/clients" ? null : client;
  return (
    <div className="mb-4">
      <a href="/clients" onClick={onPick} aria-current={active ? undefined : "page"} className="block px-2 pb-2 text-[10px] uppercase tracking-[0.8px] text-shell-muted hover:text-shell-ink">Clients</a>
      <ul className="flex flex-col gap-1">
        {CLIENTS.map((c) => (
          <li key={c.href}>
            <a href={c.href} onClick={onPick} aria-current={c === active ? "page" : undefined}
              className={`flex w-full items-center rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 hover:bg-shell-surface hover:text-shell-ink ${c === active ? "bg-shell-surface text-shell-ink" : "text-shell-muted"}`}>
              {c.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Nav({ onPick }: { onPick?: () => void }) {
  if (usePathname() !== DEAL) return null;
  return (
    <ul className="flex flex-col gap-1">
      {ITEMS.map((it) => (
        <li key={it.href}>
          <a href={it.href} onClick={onPick}
            className="flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-[13px] font-medium text-shell-muted transition-colors duration-150 hover:bg-shell-surface hover:text-shell-ink">
            {it.icon}
            {it.label}
            {it.code && (
              <span className={`ml-auto rounded-[4px] px-2 py-px font-mono text-[10px] font-semibold ${it.alert ? "bg-amber text-[#241900]" : "bg-shell-rule text-shell-muted"}`}>{it.code}</span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

const Footer = () => {
  const c = useClient();
  return (
  <div className="flex flex-col gap-2 border-t border-shell-rule pt-4">
    <div className="rounded-[5px] bg-shell-surface px-3 py-2">
      <div className="text-xs font-medium text-shell-ink">{c.who}</div>
      <div className="mt-1 text-[11px] text-shell-muted">{c.firm}</div>
    </div>
    <div className="flex items-center gap-2 px-2 font-mono text-[10px] text-shell-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-green" />
      n8n · decision log + bank-change hold
    </div>
  </div>
  );
};

export default function Workspace({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const path = usePathname();
  return (
    <div className="min-h-screen bg-shell lg:p-3">
      <div className="mx-auto max-w-[1520px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-3">
        {/* Phone and tablet: top bar with a drawer menu. */}
        <header className="sticky top-0 z-20 border-b border-shell-rule bg-shell text-shell-ink lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Brand />
            <div className="flex items-center gap-2"><NotificationBell />
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="ws-menu"
              className="rounded-[5px] border border-shell-rule px-3 py-2 text-xs font-medium">
              {menu ? "Close" : "Menu"}
            </button></div>
          </div>
          {menu && (
            <nav id="ws-menu" aria-label="Workspace navigation" className="flex flex-col gap-4 px-3 pb-4">
              <Clients onPick={() => setMenu(false)} />
              <Nav onPick={() => setMenu(false)} />
              <Footer />
            </nav>
          )}
        </header>

        {/* Desktop: sticky sidebar. */}
        <aside aria-label="Workspace navigation"
          className="sticky top-3 hidden h-[calc(100vh-24px)] flex-col rounded-[10px] border border-shell-rule bg-[#0a0c0f] px-3 py-4 text-shell-ink lg:flex">
          <div className="mb-4 flex items-center justify-between border-b border-shell-rule px-2 pb-4"><Brand /><NotificationBell align="left" /></div>
          <Clients />
          {path === DEAL && <div className="px-2 pb-2 text-[10px] uppercase tracking-[0.8px] text-shell-muted">Case file</div>}
          <Nav />
          <div className="mt-auto"><Footer /></div>
        </aside>

        <div className="min-w-0 overflow-x-clip bg-workspace lg:rounded-[5px]">{children}</div>
      </div>
    </div>
  );
}
