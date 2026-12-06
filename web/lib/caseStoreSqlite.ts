// SQLite adapter for the CaseStore port (#339), server only. It loads node:sqlite (Node 22.5+) through
// process.getBuiltinModule at call time, so no bundle imports it and static deploys never touch it.
// Every query names the firm. Cases are derived data: sync() replaces a firm's rows from the engine's manifest.
import { closeSync, openSync } from "node:fs";

import type { CaseStore, StoredCase } from "./caseStore";

type Stmt = { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown; run(...a: unknown[]): unknown };
export type Db = { exec(sql: string): void; prepare(sql: string): Stmt; close(): void };
type Row = { id: string; firm_id: string; file: string; kind: string; data: string };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cases (firm_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, file TEXT NOT NULL,
  data TEXT NOT NULL, PRIMARY KEY (firm_id, id));`;

/** Open (or create) the database at `path` in WAL mode; ":memory:" for tests. */
export function openDb(path: string): Db {
  const sqlite = process.getBuiltinModule?.("node:sqlite") as { DatabaseSync: new (p: string) => Db } | undefined;
  if (!sqlite) throw new Error("COUNTERSIGN_DB needs Node 22.5+ (node:sqlite)");
  // Create a new file owner-only (its -wal and -shm copy that mode). Never open a descriptor on an existing
  // DB: on POSIX, closing it drops SQLite's locks for this whole process.
  if (path !== ":memory:") {
    try {
      closeSync(openSync(path, "wx", 0o600));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  const db = new sqlite.DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; ${SCHEMA}`);
  return db;
}

const toCase = (r: Row): StoredCase => ({ id: r.id, firmId: r.firm_id, file: r.file, kind: r.kind, data: JSON.parse(r.data) });

export function sqliteCaseStore(db: Db): CaseStore & { sync(firmId: string, cases: StoredCase[]): void } {
  const list = db.prepare("SELECT * FROM cases WHERE firm_id = ? ORDER BY rowid");
  const get = db.prepare("SELECT * FROM cases WHERE firm_id = ? AND id = ?");
  return {
    list: (firmId) => (list.all(firmId) as Row[]).map(toCase),
    get: (firmId, id) => {
      const r = get.get(firmId, id) as Row | undefined;
      return r && toCase(r);
    },
    sync(firmId, cases) {
      const put = db.prepare("INSERT INTO cases (firm_id, id, kind, file, data) VALUES (?, ?, ?, ?, ?)");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM cases WHERE firm_id = ?").run(firmId);
        for (const c of cases.filter((c) => c.firmId === firmId)) put.run(firmId, c.id, c.kind, c.file, JSON.stringify(c.data));
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

/** COUNTERSIGN_DB set: the SQLite store, rebuilt for `firmId` from the file store's cases. Unset: the file store. */
export function caseStoreFromEnv(files: CaseStore, firmId: string, path = process.env.COUNTERSIGN_DB): CaseStore {
  if (!path) return files;
  const store = sqliteCaseStore(openDb(path));
  store.sync(firmId, files.list(firmId));
  return store;
}
