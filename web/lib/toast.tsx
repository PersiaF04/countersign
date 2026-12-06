"use client";

import { useSyncExternalStore } from "react";

export type Toast = { id: number; text: string; tone: "ok" | "pending" | "info"; undo?: () => void };

export const UNDO_MS = 5000;
const none: Toast[] = [];
let toasts = none;
let seq = 0;
const subs = new Set<() => void>();
// Queued actions still inside their undo window, keyed by toast id.
const pending = new Map<number, { timer: ReturnType<typeof setTimeout>; run: () => void }>();
const emit = () => subs.forEach((f) => f());

export function showToast(t: Omit<Toast, "id">, ms = 6000) {
  const id = ++seq;
  toasts = [...toasts, { ...t, id }].slice(-3);
  emit();
  if (ms) setTimeout(() => dismissToast(id), ms);
  return id;
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Holds `run` back for the undo window: nothing is sent until it elapses, so Undo never has to unsave anything. */
export function queueWithUndo(label: string, run: () => void, onUndo?: () => void, ms = UNDO_MS) {
  const commit = () => { pending.delete(id); dismissToast(id); run(); };
  const timer = setTimeout(commit, ms);
  const undo = () => {
    clearTimeout(timer);
    pending.delete(id);
    dismissToast(id);
    showToast({ text: `${label} undone: nothing was sent`, tone: "info" }, 3000);
    onUndo?.();
  };
  const id = showToast({ text: `${label} queued — undo for ${ms / 1000} s`, tone: "pending", undo }, 0);
  pending.set(id, { timer, run: commit });
  return undo;
}

/** Leaving the page ends the undo window: send whatever is still queued instead of dropping it. */
export function flushPending() {
  for (const { timer, run } of [...pending.values()]) { clearTimeout(timer); run(); }
}
if (typeof window !== "undefined") window.addEventListener("pagehide", flushPending);

export function useToasts() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => toasts, () => none);
}
