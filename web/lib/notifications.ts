// Session-scoped event log for the notification bell: real /api/hold and /api/decisions responses
// from this tab. Kept in sessionStorage, so it survives a reload but not a new tab. Not durable.
export type SessionEvent =
  | { kind: "hold"; at: string; logged: boolean; id?: unknown; error?: string }
  | { kind: "decision"; at: string; item: string; action: string; saved: string };
export type StoredEvent = SessionEvent & { key: string };

const KEY = "larkhall.notifications.events";
export const NOTIFY_EVENT = "larkhall-notify";

export function readEvents(): StoredEvent[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function record(e: SessionEvent) {
  try {
    const list = readEvents();
    sessionStorage.setItem(KEY, JSON.stringify([{ ...e, key: `${e.kind}:${e.at}:${list.length}` }, ...list].slice(0, 50)));
  } catch {}
  window.dispatchEvent(new Event(NOTIFY_EVENT));
}
