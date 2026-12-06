// Single-use client reply links (#448), opt in with COUNTERSIGN_CLIENT_LINK_SINGLE_USE=1. A link is spent the
// first time it answers: its SHA-256 is claimed per firm in the same store as the decision log (COUNTERSIGN_DB
// SQLite, else Vercel KV), with one atomic insert, so two replies sent at once can't both get through.
// Without either, claims live in this process's memory, which is refused in production (a restart would forget them).
import { sha256 } from "./auth/store";
import { openDb, type Db } from "./caseStoreSqlite";
import { kvCmd, kvConfigured } from "./decisionLog";

export const singleUseLinks = () => process.env.COUNTERSIGN_CLIENT_LINK_SINGLE_USE === "1";
// A KV claim outlives the link by this much, so a reply verified just before expiry still finds it.
const KV_GRACE_MS = 60 * 60 * 1000;

const SCHEMA = `CREATE TABLE IF NOT EXISTS used_client_links (firm_id TEXT NOT NULL, token_hash TEXT NOT NULL,
  used_at TEXT NOT NULL, PRIMARY KEY (firm_id, token_hash));`;
let opened: [string, Db] | undefined;
const db = (path: string) => {
  if (opened?.[0] !== path) {
    const conn = openDb(path);
    try {
      conn.exec(SCHEMA);
    } catch (e) {
      conn.close();
      throw e;
    }
    opened = [path, conn];
  }
  return opened[1];
};
const g = globalThis as { __usedClientLinks?: Set<string> };
/** Why single-use links can't work on this server, if they can't: production with no durable store to remember them in. */
export const singleUseUnavailable = () => singleUseLinks() && process.env.NODE_ENV === "production" && !process.env.COUNTERSIGN_DB && !kvConfigured()
  ? "single-use client links need COUNTERSIGN_DB or KV on this server" : undefined;
const memory = () => {
  const why = singleUseUnavailable();
  if (why) throw new Error(why);
  return (g.__usedClientLinks ??= new Set());
};
const kvKey = (firmId: string, hash: string) => `firm:${firmId}:used-link:${hash}`;

/** Claims the link for its one reply: true the first time, false once it has been used. Throws if the store is unreachable. */
export async function claimClientLink(firmId: string, token: string, exp: number, now = Date.now()): Promise<boolean> {
  const hash = sha256(token);
  if (process.env.COUNTERSIGN_DB) {
    const r = db(process.env.COUNTERSIGN_DB).prepare("INSERT OR IGNORE INTO used_client_links (firm_id, token_hash, used_at) VALUES (?, ?, ?)")
      .run(firmId, hash, new Date(now).toISOString()) as { changes: number | bigint };
    return Number(r.changes) === 1;
  }
  if (kvConfigured()) return (await kvCmd(["SET", kvKey(firmId, hash), "1", "NX", "PX", Math.max(0, exp - now) + KV_GRACE_MS])) === "OK";
  const key = `${firmId}\0${hash}`, used = memory();
  if (used.has(key)) return false;
  used.add(key);
  return true;
}

/** Whether a failed log write surely saved nothing: SQLite rolls back, KV answered with an error status, or the
 * request never left this server (its host was not found or refused the connection, #552). A KV timeout or a dropped
 * connection may have saved the reply, so the claim stays and the client checks with the firm instead. */
export const surelyUnsaved = (store: string, error: string) =>
  store === "sqlite" || /KV \d+$/.test(error) || /\((ENOTFOUND|ECONNREFUSED|EAI_AGAIN)\)$/.test(error);

/** Gives the link back when its reply surely was not saved, so the client can send it again. Best effort. */
export async function releaseClientLink(firmId: string, token: string): Promise<void> {
  const hash = sha256(token);
  try {
    if (process.env.COUNTERSIGN_DB) db(process.env.COUNTERSIGN_DB).prepare("DELETE FROM used_client_links WHERE firm_id = ? AND token_hash = ?").run(firmId, hash);
    else if (kvConfigured()) await kvCmd(["DEL", kvKey(firmId, hash)]);
    else memory().delete(`${firmId}\0${hash}`);
  } catch {}
}
