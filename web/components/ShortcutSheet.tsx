"use client";

// "?" opens a sheet listing the keyboard shortcuts; "g" then "d"/"r" switches tabs. Plain keys are
// ignored while typing, and the list only shows shortcuts this screen actually handles.
import { useEffect, useRef, useState } from "react";

type Tab = "deal" | "receipts";

export const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "K"], "Open or close the jump-to palette (⌘K on Mac)"],
  [["?"], "Open this list of shortcuts"],
  [["g", "d"], "Go to the Deal check tab"],
  [["g", "r"], "Go to the Receipts tab"],
  [["↑", "↓"], "Move through palette results (Home / End jump to the ends)"],
  [["Enter"], "Run the highlighted palette result"],
  [["Esc"], "Close the palette, this sheet or the source drawer"],
];

export function typingIn(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

// A tab switch unmounts the old view; only if the focused control went with it, land on the active tab like a click would.
function refocus(had: Element | null) {
  if (!had || had === document.body || had.isConnected) return;
  document.querySelector<HTMLElement>('nav[aria-label="Case views"] [aria-current="page"]')?.focus({ preventScroll: true });
}

export default function ShortcutSheet({ setTab }: { setTab: (t: Tab) => void }) {
  const [shown, setShown] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const show = () => { back.current = document.activeElement as HTMLElement | null; setShown(true); };
  const close = () => { setShown(false); back.current?.focus?.(); };

  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || typingIn(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "?") { e.preventDefault(); g = 0; show(); return; }
      const k = e.key.toLowerCase();
      if (g && Date.now() - g < 1000 && (k === "d" || k === "r")) { e.preventDefault(); setTab(k === "d" ? "deal" : "receipts"); g = 0; const had = document.activeElement; setTimeout(() => refocus(had), 0); return; }
      g = k === "g" ? Date.now() : 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTab]);

  useEffect(() => { if (shown) closeBtn.current?.focus(); }, [shown]);

  // Close is the only focusable control, so Tab stays on it while the sheet is open.
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Ctrl/⌘K: step aside so the palette (window listener, runs after this) opens on top with the right focus to return to.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") close();
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") { e.preventDefault(); closeBtn.current?.focus(); }
  };

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" aria-keyshortcuts="?" aria-label="Keyboard shortcuts"
        className="self-center rounded-[6px] border border-line px-2 py-1 text-[12px] text-muted transition-colors duration-150 hover:text-ink max-md:hidden">
        <kbd className="num">?</kbd>
      </button>
      {shown && (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/45 px-4 pt-[12vh]" onMouseDown={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="keys-title" onKeyDown={onKeyDown}
            onMouseDown={(e) => { e.stopPropagation(); if (e.target !== closeBtn.current) e.preventDefault(); }}
            className="on-dark w-full max-w-[440px] rounded-[8px] border border-[#333] p-4 shadow-[0_16px_48px_rgba(0,0,0,0.6)] motion-safe:[animation:rise-in_180ms_ease-out_backwards]">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="keys-title" className="font-mono text-[11px] uppercase text-muted">Keyboard shortcuts</h2>
              <button ref={closeBtn} type="button" onClick={close} className="rounded-[6px] border border-line px-2 py-1 text-[12px] text-[#ccc] hover:text-ink">Close</button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-[13px]">
              {SHORTCUTS.map(([keys, what]) => (
                <div key={what} className="contents">
                  <dt className="flex gap-1 whitespace-nowrap">
                    {keys.map((k) => <kbd key={k} className="num rounded-[3px] bg-ground px-1.5 text-[11px] text-ink">{k}</kbd>)}
                  </dt>
                  <dd className="text-[#ccc]">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
