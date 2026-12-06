"use client";

import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, type Ref } from "react";

import { toastMotion } from "../lib/motion";
import { useToasts, type Toast as T } from "../lib/toast";

/** A toast on its way out is inert: its Undo can't fire after the decision was sent, and focus leaves it at once so callers can restore it. */
function Toast({ t, enter, ref: pop }: { t: T; enter: ReturnType<typeof toastMotion>; ref?: Ref<HTMLDivElement> }) {
  const present = useIsPresent();
  const ref = useRef<HTMLDivElement>(null);
  const setRef = (el: HTMLDivElement | null) => { ref.current = el; if (typeof pop === "function") pop(el); else if (pop) pop.current = el; };
  useLayoutEffect(() => {
    if (!present && ref.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }, [present]);
  return (
    <motion.div ref={setRef} inert={!present} {...enter} className={`pointer-events-auto flex min-h-11 w-full max-w-sm items-center gap-3 rounded-[12px] border bg-paper px-3 py-2 text-body text-ink ${t.tone === "ok" ? "border-green" : t.tone === "pending" ? "border-amber-line" : "border-line"}`}>
      <span className="min-w-0 flex-1">{t.text}</span>
      {t.undo && <button onClick={t.undo} className="btn-ghost">Undo</button>}
    </motion.div>
  );
}

export default function UndoToast() {
  const toasts = useToasts();
  const enter = toastMotion(useReducedMotion());
  return (
    <div role="status" aria-live="polite" className="on-dark pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[6] flex flex-col items-center gap-2 px-4 lg:bottom-4 lg:items-end">
      <AnimatePresence initial={false} mode="popLayout">
      {toasts.map((t) => <Toast key={t.id} t={t} enter={enter} />)}
      </AnimatePresence>
    </div>
  );
}
