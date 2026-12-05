// Tiny module-level store for the live activity feed. Handlers publish what a real API
// response or agent step just returned; ActivityFeed subscribes. Nothing here invents events.
import { useSyncExternalStore } from "react";

export type Tone = "ok" | "alert" | "pending" | "info";
export type Activity = { id: number; at: string; text: string; tone: Tone; kind: string };

let events: Activity[] = [];
let seq = 0;
const subs = new Set<() => void>();
const EMPTY: Activity[] = [];

export function publish(text: string, tone: Tone = "info", kind = "agent") {
  const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  events = [{ id: ++seq, at, text, tone, kind }, ...events].slice(0, 40);
  subs.forEach((f) => f());
}

export function useActivity() {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => events,
    () => EMPTY,
  );
}
