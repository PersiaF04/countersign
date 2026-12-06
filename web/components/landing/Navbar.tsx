"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type NavLink = { id: string; label: string };

/** Fixed landing bar: wordmark, section shortcuts, one primary action; a sheet menu on phones. */
export default function Navbar({ links }: { links: NavLink[] }) {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const ids = links.map((l) => l.id).join(" ");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // While a shortcut's smooth scroll runs, keep its link lit instead of stepping through every section passed.
  const pinned = useRef<string | null>(null);
  const visible = useRef(new Set<string>());
  const sync = () => !pinned.current && setActive(ids.split(" ").findLast((id) => visible.current.has(id)) ?? null);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? visible.current.add(e.target.id) : visible.current.delete(e.target.id);
      sync();
    }, { rootMargin: "-40% 0px -55% 0px" });
    for (const id of ids.split(" ")) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [ids]);

  const go = (id: string) => {
    setOpen(false);
    setActive(id);
    pinned.current = id;
    const release = () => { if (pinned.current !== id) return; pinned.current = null; sync(); };
    window.addEventListener("scrollend", release, { once: true });
    setTimeout(release, 1000);
  };

  useEffect(() => {
    if (!open) return;
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const behind = [...header.current!.parentElement!.children].filter((el): el is HTMLElement => el !== header.current && !(el as HTMLElement).inert);
    for (const el of behind) el.inert = true;
    const items = () => [...header.current!.querySelectorAll<HTMLElement>("a[href], button")].filter((el) => el.offsetParent !== null);
    items()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); return; }
      if (e.key !== "Tab") return;
      const all = items(), first = all[0], last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const wide = window.matchMedia("(min-width: 641px)");
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = body;
      for (const el of behind) el.inert = false;
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const link = (l: NavLink, sheet = false) => (
    <a key={l.id} href={`#${l.id}`} aria-current={active === l.id ? "location" : undefined} onClick={() => go(l.id)}
      className={`lp-nav-link inline-flex min-h-11 items-center rounded-button text-body text-muted hover:text-ink aria-[current]:text-ink ${sheet ? "w-full px-4" : "lp-nav-bar px-3"}`}>
      {l.label}
    </a>
  );

  return (
    <header ref={header} data-scrolled={scrolled || open || undefined}
      className="lp-nav fixed inset-x-0 top-0 z-40 border-b border-transparent transition-[background-color,border-color] data-[scrolled]:border-line data-[scrolled]:bg-ground/80 data-[scrolled]:backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-8">
        <Link href="/" onClick={() => setOpen(false)} className="mr-auto inline-flex min-h-11 items-center font-display text-body-lg font-semibold text-ink">Countersign</Link>
        <nav aria-label="Sections" className="hidden min-[641px]:flex">{links.map((l) => link(l))}</nav>
        <Link href="/desk" onClick={() => setOpen(false)} className="lp-nav-link ml-auto inline-flex min-h-11 items-center rounded-button px-3 text-body text-muted hover:text-ink">Open the desk</Link>
        <button ref={toggle} type="button" aria-expanded={open} aria-controls="lp-nav-sheet" onClick={() => setOpen((o) => !o)}
          className="inline-flex size-11 items-center justify-center rounded-button text-ink hover:bg-edge-1 min-[641px]:hidden">
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            {open ? <path d="M4 4l10 10M14 4L4 14" /> : <path d="M2 5h14M2 9h14M2 13h14" />}
          </svg>
        </button>
      </div>
      {open && (
        <nav id="lp-nav-sheet" aria-label="Sections" className="absolute inset-x-0 top-full h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-line bg-ground py-2 min-[641px]:hidden">
          {links.map((l) => link(l, true))}
          <Link href="/desk" onClick={() => setOpen(false)} className="lp-nav-link inline-flex min-h-11 w-full items-center rounded-button px-4 text-body text-muted hover:text-ink">Open the desk</Link>
        </nav>
      )}
    </header>
  );
}
