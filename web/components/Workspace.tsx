"use client";

// Workspace chrome ported from Karthik's static design (was web/public/workspace.html):
// a black shell with a sticky sidebar and a grey working panel that holds the review screen.
// Below lg the sidebar becomes a top bar with a drawer menu.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { FIRM, REVIEWER } from "../lib/firm";
import SampleBanner from "./SampleBanner";

type Item = { label: string; href: string; icon: React.ReactNode };

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[15px] w-[15px] shrink-0" aria-hidden="true">{d}</svg>
);

const ITEMS: Item[] = [
  { label: "Queue", href: "/desk", icon: svg(<><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="M9 21V9" /></>) },
  { label: "Clients", href: "/clients", icon: svg(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>) },
  { label: "Payments", href: "/payments", icon: svg(<><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>) },
  { label: "Channels", href: "/channels", icon: svg(<><rect x="7" y="2" width="10" height="20" rx="2" /><line x1="11" y1="18" x2="13" y2="18" /></>) },
  { label: "Files", href: "/upload", icon: svg(<><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></>) },
  { label: "Settings", href: "/settings", icon: svg(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>) },
  { label: "Countersign home", href: "/", icon: svg(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>) },
];

const Brand = () => (
  <a href="/" title="Back to the Countersign home page" className="-mx-2 flex min-h-11 items-center gap-2 rounded-button px-2 text-shell-ink transition-colors duration-150 hover:bg-shell-surface">
    <svg width="16" height="13" viewBox="0 0 16 13" fill="none" aria-hidden="true">
      <path d="M1 12L5.5 1.5L8.5 7.5L11.5 2.5L15 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="font-display text-caption font-bold tracking-[1.2px]">Countersign</span>
    <span className="text-caption text-shell-muted">review desk</span>
  </a>
);

function isActive(href: string, path: string | null) {
  if (!path) return false;
  if (href === "/desk") return path === "/desk" || path.startsWith("/desk/") || path === "/cases" || path.startsWith("/cases/");
  return path === href || path.startsWith(`${href}/`);
}

function Nav({ onPick }: { onPick?: () => void }) {
  const path = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {ITEMS.map((it) => {
        const active = isActive(it.href, path);
        return (
          <li key={it.href}>
            <a href={it.href} onClick={onPick} aria-current={active ? "page" : undefined}
              className={`flex min-h-11 w-full items-center gap-3 rounded-button px-3 py-2 text-body font-medium transition-colors duration-150 hover:bg-shell-surface hover:text-shell-ink ${active ? "bg-shell-surface text-shell-ink" : "text-shell-muted"}`}>
              {it.icon}
              {it.label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

const Footer = () => (
  <div className="border-t border-shell-rule pt-4">
    <div className="rounded-card bg-shell-surface px-3 py-2">
      <div className="text-caption font-medium text-shell-ink">{REVIEWER}</div>
      <div className="mt-1 text-caption text-shell-muted">{FIRM}</div>
    </div>
  </div>
);

export default function Workspace({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      menuBtn.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  return (
    <div className="min-h-screen bg-shell lg:p-3">
      <div className="mx-auto max-w-[1520px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-3">
        {/* Phone and tablet: top bar with a drawer menu. */}
        <header style={{ viewTransitionName: "ws-top" }} className="ws-topbar sticky top-0 z-20 border-b border-shell-rule bg-shell text-shell-ink lg:hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <Brand />
            <button ref={menuBtn} type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="ws-menu"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-card border border-shell-rule px-4 text-body font-medium">
              {menu ? "Close" : "Menu"}
            </button>
          </div>
          {menu && (
            <nav id="ws-menu" aria-label="Workspace navigation" className="flex flex-col gap-4 border-t border-shell-rule px-3 py-3">
              <Nav onPick={() => setMenu(false)} />
              <Footer />
            </nav>
          )}
        </header>

        {/* Desktop: sticky sidebar. */}
        <aside aria-label="Workspace navigation" style={{ viewTransitionName: "ws-nav" }}
          className="sticky top-3 hidden h-[calc(100vh-24px)] flex-col rounded-card border border-shell-rule bg-[#0a0c0f] px-3 py-4 text-shell-ink lg:flex">
          <div className="mb-4 flex items-center justify-between border-b border-shell-rule px-2 pb-3"><Brand /></div>
          <Nav />
          <div className="mt-auto"><Footer /></div>
        </aside>

        {/* --ws-banner: the sample banner's fixed desktop height, so a sticky panel can rest exactly below it (CaseView). */}
        <div className="min-w-0 overflow-x-clip bg-workspace lg:rounded-card has-[>[data-sample-banner]]:[--ws-banner:41px]">
          <SampleBanner />
          {children}
        </div>
      </div>
    </div>
  );
}
