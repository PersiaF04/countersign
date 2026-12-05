"use client";

import { useToasts } from "../lib/toast";

export default function UndoToast() {
  const toasts = useToasts();
  return (
    <div role="status" aria-live="polite" className="on-dark pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[6] flex flex-col items-center gap-2 px-4 lg:bottom-4 lg:items-end">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex min-h-11 w-full max-w-sm items-center gap-3 rounded-[12px] border bg-paper px-3 py-2 text-body text-ink ${t.tone === "ok" ? "border-green" : t.tone === "pending" ? "border-amber-line" : "border-line"}`}>
          <span className="min-w-0 flex-1">{t.text}</span>
          {t.undo && <button onClick={t.undo} className="btn-ghost">Undo</button>}
        </div>
      ))}
    </div>
  );
}
