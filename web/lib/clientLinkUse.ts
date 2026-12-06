// Single-use client reply links (#448), opt in with COUNTERSIGN_CLIENT_LINK_SINGLE_USE=1. A link is spent the
// first time it answers: its SHA-256 is claimed per firm in the same store as the decision log (COUNTERSIGN_DB
// SQLite, else Vercel KV with the key expiring with the link, else this server's memory). The claim is one atomic
// insert, so two replies sent at once can't both get through.
import { sha256 } from "./auth/store";
import { openDb, type Db } from "./caseStoreSqlite";
import { kvCmd, kvConfigured } from "./decisionLog";

export const singleUseLinks = () => process.env.COUNTERSIGN_CLIENT_LINK_SINGLE_USE === "1";

const SCHEMA = `CREATE TABLE IF NOT EXISTS used_client_links (firm_id TEXT NOT NULL, token_hash TEXT NOT NULL,
  used_at TEXT NOT NULL, PRIMARY KEY (firm_id, token_hash));`;
let opened: [string, Db] | undefined;
const db = (path: string) => {
  if (opened?.[0] !== path) {
    opened = [path, openDb(path)];
    opened[1].exec(SCHEMA);
  }
  return opened[1];
};
const g = globalThis as { __usedClientLinks?: Set<string> };
const memory = () => (g.__usedClientLinks ??= new Set());

/** Claims the link for its one reply: true the first time, false once it has been used. Throws if the store is unreachable. */
export async function claimClientLink(firmId: string, token: string, exp: number, now = Date.now()): Promise<boolean> {
  const hash = sha256(token);
  if (process.env.COUNTERSIGN_DB) {
    const r = db(process.env.COUNTERSIGN_DB).prepare("INSERT OR IGNORE INTO used_client_links (firm_id, token_hash, used_at) VALUES (?, ?, ?)")
      .run(firmId, hash, new Date(now).toISOString()) as { changes: number | bigint };
    return Number(r.changes) === 1;
  }
  if (kvConfigured()) return (await kvCmd(["SET", `firm:${firmId}:used-link:${hash}`, "1", "NX", "PX", Math.max(1, exp - now)])) === "OK";
  const key = `${firmId}\0${hash}`, used = memory();
  if (used.has(key)) return false;
  used.add(key);
  return true;
}
