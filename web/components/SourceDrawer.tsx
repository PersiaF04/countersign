"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

// Slide-over shell for the source drawer: a labelled modal dialog. Focus moves to the first control on
// open, Tab stays inside, Esc or a backdrop click closes, and focus returns to whatever opened it.
export default function SourceDrawer({ labelledBy, onClose, children }: { labelledBy: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Another layer (e.g. the command palette) holds focus: leave its keys alone.
      const at = document.activeElement;
      if (panel.current && at && at !== document.body && !panel.current.contains(at)) return;
      if (e.key === "Escape") { e.preventDefault(); close.current(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      const inside = panel.current.contains(at);
      if (e.shiftKey && (at === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-black/45 max-md:z-30" onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={labelledBy}
        className="on-dark h-full w-full max-w-[440px] overflow-y-auto border-l border-[#333] p-4 max-md:overflow-x-hidden max-md:p-4" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
