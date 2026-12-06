// Decisions and the audit log in the COUNTERSIGN_DB SQLite file (#339), server only. Both tables are
// append-only and every read names the firm. The audit half matches AuthStore's appendAudit/listAudit (#340).
import type { AuthStore } from "./auth/store";
import type { AuditRow } from "./auth/types";
import type { Db } from "./caseStoreSqlite";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS decisions (seq INTEGER PRIMARY KEY AUTOINCREMENT, firm_id TEXT NOT NULL, item TEXT NOT NULL,
  action TEXT NOT NULL, by TEXT NOT NULL, at TEXT NOT NULL, entry TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS decisions_by_firm ON decisions (firm_id, at);
CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL,
  firm_id TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT);`;

type Entry = { item: string; action: string; by: string; at: string };

export function sqliteDecisions<T extends Entry>(db: Db, firmId: string) {
  db.exec(SCHEMA);
  const put = db.prepare("INSERT INTO decisions (firm_id, item, action, by, at, entry) VALUES (?, ?, ?, ?, ?, ?)");
  const recent = db.prepare("SELECT entry FROM decisions WHERE firm_id = ? ORDER BY at DESC, seq DESC LIMIT ?");
  return {
    record: (e: T) => void put.run(firmId, e.item, e.action, e.by, e.at, JSON.stringify(e)),
    /** Newest first, at most `max`. */
    list: (max: number): T[] => (recent.all(firmId, max) as { entry: string }[]).map((r) => JSON.parse(r.entry)),
  };
}

type AuditDbRow = { id: string; at: string; firm_id: string; user_id: string; action: AuditRow["action"]; target: string; detail: string | null };

export function sqliteAudit(db: Db): Pick<AuthStore, "appendAudit" | "listAudit"> {
  db.exec(SCHEMA);
  const put = db.prepare("INSERT INTO audit (id, at, firm_id, user_id, action, target, detail) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const list = db.prepare("SELECT * FROM audit WHERE firm_id = ? ORDER BY seq DESC");
  return {
    appendAudit: (r) => void put.run(r.id, r.at, r.firmId, r.userId, r.action, r.target, r.detail ?? null),
    listAudit: (firmId) => (list.all(firmId) as AuditDbRow[]).map((r) => ({
      id: r.id, at: r.at, firmId: r.firm_id, userId: r.user_id, action: r.action, target: r.target,
      ...(r.detail !== null && { detail: r.detail }),
    })),
  };
}
