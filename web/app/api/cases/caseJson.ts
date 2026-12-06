import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { authEnabled } from "../../../lib/auth/types";
import { fileCaseStore, type CaseManifest, type CaseStore } from "../../../lib/caseStore";
import { openDb, sqliteCaseStore, type Db } from "../../../lib/caseStoreSqlite";
import { CASES, FILE_STORE, casesFrom, type Case } from "../../../lib/cases";
import { loadedFirm, outputDir, type LoadedFirm } from "../../../lib/engineOutput";
import { firm as sampleFirm } from "../../../lib/firm";

/** A real firm's case manifest, `<COUNTERSIGN_OUT>/cases/index.json` (engine/CONTRACT.md), read now; none yet is no cases. */
function outputCases(f: LoadedFirm, out: string): CaseStore {
  const dir = path.join(out, "cases"), index = path.join(dir, "index.json");
  const manifest: CaseManifest = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : { schemaVersion: 1, cases: [] };
  return fileCaseStore({ ...manifest, cases: manifest.cases.filter((c) => c.firmId === f.firmId) }, (file) => {
    const p = path.resolve(dir, file);
    return p.startsWith(out + path.sep) && existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined;
  });
}

let cached: [string, Case[]] | undefined;
let conn: [string, Db] | undefined;
/** The SQLite store at `db`, synced for `firmId` from `files`: one connection per process, reused across calls (#532). */
function dbStore(files: CaseStore, firmId: string, db: string): CaseStore {
  if (conn?.[0] !== db) {
    conn?.[1].close();
    conn = undefined; // a failed open leaves no closed handle behind
    conn = [db, openDb(db)];
  }
  const store = sqliteCaseStore(conn[1]);
  store.sync(firmId, files.list(firmId));
  return store;
}
/**
 * The loaded firm's cases (#512): the sample firm's bundled files, or a real firm's engine output read at request time.
 * With COUNTERSIGN_DB set they go through the SQLite CaseStore under that firm's id (#339). Only the bundled sample is
 * cached (once per process); a real firm's are read and synced on every call, so gateText checks drafts against a
 * rerun's new figures (#532).
 */
export function firmCases(open: boolean): Case[] | { error: string } {
  const f = loadedFirm(open), db = process.env.COUNTERSIGN_DB, sample = f.firmId === sampleFirm.id; // by id: a copied config counts
  if (sample && !db) return CASES;
  const out = sample ? "" : outputDir(open, f);
  if (typeof out !== "string") return out;
  const key = `${db}\0${f.firmId}\0${out}`;
  if (db && sample && cached?.[0] === key) return cached[1];
  try {
    const files = sample ? FILE_STORE : outputCases(f, out);
    const cases = casesFrom(db ? dbStore(files, f.firmId, db) : files, f.firmId);
    if (db && sample) cached = [key, cases];
    return cases;
  } catch (e) {
    return { error: `this firm's cases can't be read: ${(e as Error).message}` };
  }
}
/** firmCases, with no cases when they can't be read (callers that only look one up). */
export const serverCases = (open: boolean): Case[] => {
  const c = firmCases(open);
  return Array.isArray(c) ? c : [];
};
/** One of the cases this server holds now (auth off: the demo's; on: the loaded firm's), never another firm's. */
export const loadedCase = (id: string): Case | undefined => serverCases(!authEnabled()).find((c) => c.id === id);

// Absolute links for n8n: NEXT_PUBLIC_SITE_URL when set, else the origin the request came in on.
export const siteBase = (req: Request) => (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");

export const caseJson = (c: Case, base: string) => ({
  id: c.id,
  kind: c.kind,
  client: { id: c.client.id, name: c.client.name, contact: c.client.contact },
  title: c.title ?? c.ask.text,
  status: c.status,
  due: c.due ?? null,
  atRisk_pence: c.atRisk,
  headline: c.verdict.headline,
  // question is "we asked the client something and are waiting" — never fall back to the ask, that's the client's own message.
  question: c.question?.text ?? null,
  alerts: c.alerts.map((a) => ({ title: a.title, amount_pence: a.amount?.pence ?? null })),
  url: `${base}/cases/${c.id}`,
});
