// SQLite adapter for the AuthStore port (#368), on the #339 database (COUNTERSIGN_DB). Every change is one
// statement or one BEGIN IMMEDIATE transaction, so the server and scripts/invite.mjs can write at once
// without losing an update. Rows keep their record as JSON next to the columns they are looked up by.
import type { Db } from "../caseStoreSqlite";
import type { AuthStore } from "./store";
import { CHALLENGE_TTL_MS, MAX_CHALLENGES, type AuditRow, type Challenge, type Credential, type Invite, type Session, type User } from "./types";

// scripts/invite.mjs creates auth_invites with the same statement; keep the two in step.
export const AUTH_SCHEMA = `
CREATE TABLE IF NOT EXISTS auth_invites (token_hash TEXT PRIMARY KEY, firm_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_challenges (challenge TEXT PRIMARY KEY, expires_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, firm_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_credentials (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, firm_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS auth_users_firm ON auth_users (firm_id);
CREATE INDEX IF NOT EXISTS auth_audit_firm ON auth_audit (firm_id, seq);`;

type Row = { data: string } | undefined;
const parse = <T>(r: Row): T | undefined => (r ? (JSON.parse(r.data) as T) : undefined);
const live = (expiresAt: string, now: Date) => Date.parse(expiresAt) > now.getTime();

export function sqliteAuthStore(db: Db): AuthStore {
  db.exec(AUTH_SCHEMA);
  const q = (sql: string) => db.prepare(sql);
  const tx = <T>(fn: () => T): T => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const findInvite = (h: string, now: Date) => {
    const i = parse<Invite>(q("SELECT data FROM auth_invites WHERE token_hash = ?").get(h) as Row);
    return i && !i.usedAt && live(i.expiresAt, now) ? i : undefined;
  };
  return {
    putInvite: (i) => void q("INSERT INTO auth_invites (token_hash, firm_id, data) VALUES (?, ?, ?)").run(i.tokenHash, i.firmId, JSON.stringify(i)),
    findInvite,
    useInvite: (h, now) => tx(() => {
      const i = findInvite(h, now);
      if (!i) return undefined;
      i.usedAt = now.toISOString();
      q("UPDATE auth_invites SET data = ? WHERE token_hash = ?").run(JSON.stringify(i), h);
      return i;
    }),
    // As the memory adapter: expired ceremonies go when a new one starts, and only the newest MAX_CHALLENGES stay.
    putChallenge: (c) => tx(() => {
      const issued = new Date(Date.parse(c.expiresAt) - CHALLENGE_TTL_MS).toISOString();
      q("DELETE FROM auth_challenges WHERE expires_at <= ?").run(issued);
      q("INSERT OR REPLACE INTO auth_challenges (challenge, expires_at, data) VALUES (?, ?, ?)").run(c.challenge, c.expiresAt, JSON.stringify(c));
      q("DELETE FROM auth_challenges WHERE rowid NOT IN (SELECT rowid FROM auth_challenges ORDER BY rowid DESC LIMIT ?)").run(MAX_CHALLENGES);
    }),
    takeChallenge: (ch, now) => tx(() => {
      const c = parse<Challenge>(q("SELECT data FROM auth_challenges WHERE challenge = ?").get(ch) as Row);
      q("DELETE FROM auth_challenges WHERE challenge = ? OR expires_at <= ?").run(ch, now.toISOString());
      return c && live(c.expiresAt, now) ? c : undefined;
    }),
    putUser: (u) => void q("INSERT INTO auth_users (id, firm_id, data) VALUES (?, ?, ?)").run(u.id, u.firmId, JSON.stringify(u)),
    getUser: (id) => parse<User>(q("SELECT data FROM auth_users WHERE id = ?").get(id) as Row),
    listUsers: (firmId) => (q("SELECT data FROM auth_users WHERE firm_id = ? ORDER BY rowid").all(firmId) as Row[]).map((r) => parse<User>(r)!),
    putCredential: (c) => void q("INSERT INTO auth_credentials (id, data) VALUES (?, ?)").run(c.id, JSON.stringify(c)),
    getCredential: (id) => parse<Credential>(q("SELECT data FROM auth_credentials WHERE id = ?").get(id) as Row),
    setCounter: (id, counter) => void q("UPDATE auth_credentials SET data = json_set(data, '$.counter', ?) WHERE id = ?").run(counter, id),
    putSession: (s) => void q("INSERT INTO auth_sessions (token_hash, expires_at, data) VALUES (?, ?, ?)").run(s.tokenHash, s.expiresAt, JSON.stringify(s)),
    getSession: (h, now) => {
      const s = parse<Session>(q("SELECT data FROM auth_sessions WHERE token_hash = ?").get(h) as Row);
      return s && live(s.expiresAt, now) ? s : undefined;
    },
    deleteSession: (h) => void q("DELETE FROM auth_sessions WHERE token_hash = ?").run(h),
    appendAudit: (row) => void q("INSERT INTO auth_audit (firm_id, data) VALUES (?, ?)").run(row.firmId, JSON.stringify(row)),
    listAudit: (firmId) => (q("SELECT data FROM auth_audit WHERE firm_id = ? ORDER BY seq DESC").all(firmId) as Row[]).map((r) => parse<AuditRow>(r)!),
  };
}
