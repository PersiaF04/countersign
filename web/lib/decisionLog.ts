// Decision history behind GET /api/decisions. The n8n decision-log webhook is write-only (it stores a
// row and returns its id), so history is kept here: Vercel KV (Upstash REST) when KV_REST_API_URL and
// KV_REST_API_TOKEN are set, else an in-memory ring buffer that lasts only as long as this server process.
import type { SignedOn } from "./signedOn";

// `signed_on` (figures and sources at sign-off) is absent on entries logged before it existed.
export type Decision = { item: string; action: string; by: string; note: string; at: string; signed_on?: SignedOn };
// `persisted`/`via`/`id`/`error` describe the n8n save; `logError` marks an entry KV refused (kept in memory only).
export type Logged = Decision & { persisted: boolean; via: string | null; id: string | number | null; error?: string; logError?: string };
export type LogStore = "kv" | "memory";
export type LogResult = { store: LogStore; durable: boolean; decisions: Logged[]; note?: string; error?: string };

const KEY = "larkhall:decisions";
// KV keeps every decision (it may be the only copy when no n8n webhook is set); MAX bounds what is shown and the memory ring.
const MAX = 50;
const ring: Logged[] = ((globalThis as { __decisionRing?: Logged[] }).__decisionRing ??= []);
const SESSION_NOTE = "Session-only: kept in this server's memory, lost on restart or on another server instance. Not durable.";

const kv = () => {
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
};

async function kvCmd(cmd: (string | number)[]) {
  const c = kv()!;
  const res = await fetch(c.url, {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) throw new Error(`KV ${res.status}`);
  return (await res.json()).result;
}

export const kvConfigured = () => kv() !== null;

export async function record(entry: Logged): Promise<{ store: LogStore; error?: string }> {
  if (kv()) {
    try {
      await kvCmd(["LPUSH", KEY, JSON.stringify(entry)]);
      return { store: "kv" };
    } catch (e) {
      const error = `log store not reachable: ${(e as Error).message}`;
      remember({ ...entry, logError: error });
      return { store: "kv", error };
    }
  }
  remember(entry);
  return { store: "memory" };
}

function remember(entry: Logged) {
  ring.unshift(entry);
  ring.length = Math.min(ring.length, MAX);
}

export async function list(): Promise<LogResult> {
  if (kv()) {
    try {
      const rows: string[] = (await kvCmd(["LRANGE", KEY, 0, MAX - 1])) ?? [];
      const all = [...ring, ...rows.map((r) => JSON.parse(r) as Logged)].sort((a, b) => b.at.localeCompare(a.at));
      return { store: "kv", durable: true, decisions: all.slice(0, MAX) };
    } catch (e) {
      return { store: "kv", durable: false, decisions: [], error: `log store not connected: ${(e as Error).message}` };
    }
  }
  return { store: "memory", durable: false, decisions: [...ring], note: SESSION_NOTE };
}
