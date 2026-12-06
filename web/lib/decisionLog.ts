// Decision history behind GET /api/decisions. The n8n decision-log webhook is write-only (it stores a
// row and returns its id), so history is kept here: Vercel KV (Upstash REST) when KV_REST_API_URL and
// KV_REST_API_TOKEN are set, else an in-memory ring buffer that lasts only as long as this server process.
// COUNTERSIGN_DB (self-hosted, #339) wins over both: decisions go into the `decisions` table of that SQLite file.
import { openDb } from "./caseStoreSqlite";
import { sqliteDecisions } from "./decisionStoreSqlite";
import { currentFirm } from "./engineOutput";
import { firm as sampleFirm } from "./firm";
import type { Delivery } from "./delivery";
import type { SignedOn } from "./signedOn";
import type { DecisionKind } from "./decisionKind";

// Decision kinds live in the import-free decisionKind.ts so client components can use them (#499).
export { DECISION_KINDS, kindOf, type DecisionKind } from "./decisionKind";

// `signed_on` (figures and sources at sign-off) is absent on entries logged before it existed.
// `delivery` (#412) is set on approvals of kind "answer" only: whether the signed text was sent to the client.
export type Decision = {
  item: string; action: string; kind?: DecisionKind; by: string; note: string; at: string; signed_on?: SignedOn; delivery?: Delivery;
  catch_id?: string; client_id?: string; invoice?: string | null; new_account?: string | null; phone_called?: string;
};
// `persisted`/`via`/`id`/`error` describe the n8n save; `logError` marks an entry KV refused (kept in memory only).
export type Logged = Decision & { persisted: boolean; via: string | null; id: string | number | null; error?: string; logError?: string };
export type LogStore = "sqlite" | "kv" | "memory";
export type LogResult = { store: LogStore; durable: boolean; decisions: Logged[]; note?: string; error?: string };

const KEY = "larkhall:decisions";
// KV keeps every decision (it may be the only copy when no n8n webhook is set); MAX bounds what is shown and the memory ring.
const MAX = 50;
const SAMPLE_RING: Logged[] = ((globalThis as { __decisionRing?: Logged[] }).__decisionRing ??= []);
const rings = new Map<string, Logged[]>();
/** Each firm's log is its own (#510): the sample firm keeps the original KV key and ring, a real firm gets its own. */
function scope() {
  const f = currentFirm();
  if (f.firmId === sampleFirm.id) return { firmId: f.firmId, key: KEY, ring: SAMPLE_RING };
  if (!rings.has(f.firmId)) rings.set(f.firmId, []);
  return { firmId: f.firmId, key: `firm:${f.firmId}:decisions`, ring: rings.get(f.firmId)! };
}
const SESSION_NOTE = "Session-only: kept in this server's memory, lost on restart or on another server instance. Not durable.";

const kv = () => {
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
};

/** An error's message with its cause's code, if any: fetch's bare "fetch failed" keeps "(ECONNREFUSED)" (#552). */
export const withCause = (e: unknown) => {
  const c = (e as { cause?: { code?: unknown; errors?: { code?: unknown }[] } }).cause;
  const code = c?.code ?? c?.errors?.[0]?.code;
  return `${(e as Error).message}${typeof code === "string" ? ` (${code})` : ""}`;
};

export async function kvCmd(cmd: (string | number)[]) {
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

/** Vercel KV (Upstash REST) is configured. */
export const kvConfigured = () => !!kv();

let opened: [string, ReturnType<typeof sqliteDecisions<Logged>>] | undefined;
function sqlite() {
  const path = process.env.COUNTERSIGN_DB;
  if (!path) return null;
  const { firmId } = scope(), key = `${path}\0${firmId}`;
  if (opened?.[0] !== key) opened = [key, sqliteDecisions<Logged>(openDb(path), firmId)];
  return opened[1];
}

/** The durable log in use, if any: its write counts as the save when no n8n webhook is set. */
export const durableStore = (): LogStore | null => (process.env.COUNTERSIGN_DB ? "sqlite" : kv() ? "kv" : null);

export async function record(entry: Logged): Promise<{ store: LogStore; error?: string }> {
  if (process.env.COUNTERSIGN_DB) {
    try {
      sqlite()!.record(entry);
      return { store: "sqlite" };
    } catch (e) {
      const error = `log store not reachable: ${(e as Error).message}`;
      remember({ ...entry, logError: error });
      return { store: "sqlite", error };
    }
  }
  if (kv()) {
    try {
      await kvCmd(["LPUSH", scope().key, JSON.stringify(entry)]);
      return { store: "kv" };
    } catch (e) {
      const error = `log store not reachable: ${withCause(e)}`;
      remember({ ...entry, logError: error });
      return { store: "kv", error };
    }
  }
  remember(entry);
  return { store: "memory" };
}

function remember(entry: Logged) {
  const { ring } = scope();
  ring.unshift(entry);
  ring.length = Math.min(ring.length, MAX);
}

export async function list(): Promise<LogResult> {
  const { key, ring } = scope();
  if (process.env.COUNTERSIGN_DB) {
    try {
      const all = [...ring.filter((d) => d.logError), ...sqlite()!.list(MAX)].sort((a, b) => b.at.localeCompare(a.at));
      return { store: "sqlite", durable: true, decisions: all.slice(0, MAX) };
    } catch (e) {
      return { store: "sqlite", durable: false, decisions: [], error: `log store not connected: ${(e as Error).message}` };
    }
  }
  if (kv()) {
    try {
      const rows: string[] = (await kvCmd(["LRANGE", key, 0, MAX - 1])) ?? [];
      const all = [...ring, ...rows.map((r) => JSON.parse(r) as Logged)].sort((a, b) => b.at.localeCompare(a.at));
      return { store: "kv", durable: true, decisions: all.slice(0, MAX) };
    } catch (e) {
      return { store: "kv", durable: false, decisions: [], error: `log store not connected: ${(e as Error).message}` };
    }
  }
  return { store: "memory", durable: false, decisions: [...ring], note: SESSION_NOTE };
}
