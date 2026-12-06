// AuthStore port (#340): users, passkeys, invites, challenges, sessions and audit rows, always read by firm or by hash.
// Memory adapter for tests; SQLite (storeSqlite.ts) when COUNTERSIGN_DB is set; else the JSON file for dev.
// scripts/invite.mjs writes the SQLite and file stores too.
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { openDb, type Db } from "../caseStoreSqlite";
import { sqliteAuthStore } from "./storeSqlite";
import { CHALLENGE_TTL_MS, MAX_CHALLENGES, type AuditRow, type Challenge, type Credential, type Invite, type Session, type User } from "./types";

export interface AuthData { users: User[]; credentials: Credential[]; invites: Invite[]; challenges: Challenge[]; sessions: Session[]; audit: AuditRow[] }
export const emptyAuthData = (): AuthData => ({ users: [], credentials: [], invites: [], challenges: [], sessions: [], audit: [] });

export interface AuthStore {
  putInvite(i: Invite): void;
  /** The invite while it is unused and unexpired. */
  findInvite(tokenHash: string, now: Date): Invite | undefined;
  /** Marks the invite used and returns it; undefined if it was already used or has expired. */
  useInvite(tokenHash: string, now: Date): Invite | undefined;
  putChallenge(c: Challenge): void;
  /** Deletes the challenge and returns it, so it works once; undefined if unknown or expired. */
  takeChallenge(challenge: string, now: Date): Challenge | undefined;
  putUser(u: User): void;
  getUser(id: string): User | undefined;
  listUsers(firmId: string): User[];
  putCredential(c: Credential): void;
  getCredential(id: string): Credential | undefined;
  setCounter(id: string, counter: number): void;
  putSession(s: Session): void;
  getSession(tokenHash: string, now: Date): Session | undefined;
  deleteSession(tokenHash: string): void;
  appendAudit(row: AuditRow): void;
  /** Newest first. */
  listAudit(firmId: string): AuditRow[];
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const live = (expiresAt: string, now: Date) => Date.parse(expiresAt) > now.getTime();
export { MAX_CHALLENGES };

export function memoryAuthStore(d: AuthData = emptyAuthData()): AuthStore {
  const findInvite = (h: string, now: Date) => d.invites.find((i) => i.tokenHash === h && !i.usedAt && live(i.expiresAt, now));
  return {
    putInvite: (i) => void d.invites.push(i),
    findInvite,
    useInvite: (h, now) => {
      const i = findInvite(h, now);
      if (i) i.usedAt = now.toISOString();
      return i;
    },
    // Unfinished ceremonies are dropped when they expire, and only the newest MAX_CHALLENGES are kept.
    putChallenge: (c) => {
      const issued = new Date(Date.parse(c.expiresAt) - CHALLENGE_TTL_MS);
      d.challenges = [...d.challenges.filter((x) => live(x.expiresAt, issued)), c].slice(-MAX_CHALLENGES);
    },
    takeChallenge: (ch, now) => {
      const c = d.challenges.find((x) => x.challenge === ch);
      d.challenges = d.challenges.filter((x) => x !== c && live(x.expiresAt, now));
      return c && live(c.expiresAt, now) ? c : undefined;
    },
    putUser: (u) => void d.users.push(u),
    getUser: (id) => d.users.find((u) => u.id === id),
    listUsers: (firmId) => d.users.filter((u) => u.firmId === firmId),
    putCredential: (c) => void d.credentials.push(c),
    getCredential: (id) => d.credentials.find((c) => c.id === id),
    setCounter: (id, counter) => {
      const c = d.credentials.find((x) => x.id === id);
      if (c) c.counter = counter;
    },
    putSession: (s) => void d.sessions.push(s),
    getSession: (h, now) => d.sessions.find((s) => s.tokenHash === h && live(s.expiresAt, now)),
    deleteSession: (h) => void (d.sessions = d.sessions.filter((s) => s.tokenHash !== h)),
    appendAudit: (row) => void d.audit.push(row),
    listAudit: (firmId) => d.audit.filter((r) => r.firmId === firmId).reverse(),
  };
}

const READS = new Set(["findInvite", "getUser", "listUsers", "getCredential", "getSession", "listAudit"]);

/** Reads the file on every call and writes it back (atomically) after every change. One server process only. */
export function fileAuthStore(file: string): AuthStore {
  const load = (): AuthData => (fs.existsSync(file) ? { ...emptyAuthData(), ...JSON.parse(fs.readFileSync(file, "utf8")) } : emptyAuthData());
  const save = (d: AuthData) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(d, null, 1));
    fs.renameSync(`${file}.${process.pid}.tmp`, file);
  };
  const ops = Object.keys(memoryAuthStore()) as (keyof AuthStore)[];
  return Object.fromEntries(ops.map((op) => [op, (...args: unknown[]) => {
    const d = load();
    const out = (memoryAuthStore(d)[op] as (...a: unknown[]) => unknown)(...args);
    if (!READS.has(op)) save(d);
    return out;
  }])) as unknown as AuthStore;
}

/** Upgrading to SQLite keeps people signed up: the JSON file's rows are copied in once (a row already there is
 * skipped), then the file is renamed `<file>.imported`. Unfinished challenges are not copied. It all runs in one
 * BEGIN IMMEDIATE transaction that re-checks the file, so a second worker starting at once imports nothing
 * (and can't bring back a session the first one's users have since signed out). */
export function importAuthFile(db: Db, store: AuthStore, file: string) {
  if (!fs.existsSync(file)) return;
  db.exec("BEGIN IMMEDIATE");
  try {
    if (fs.existsSync(file)) {
      const d: AuthData = { ...emptyAuthData(), ...JSON.parse(fs.readFileSync(file, "utf8")) };
      const copy = <T>(rows: T[], put: (r: T) => void) => rows.forEach((r) => {
        try {
          put(r);
        } catch (e) {
          if (!/UNIQUE/.test(String(e))) throw e;
        }
      });
      copy(d.users, store.putUser);
      copy(d.credentials, store.putCredential);
      copy(d.invites, store.putInvite);
      copy(d.sessions, store.putSession);
      copy(d.audit, store.appendAudit);
      fs.renameSync(file, `${file}.imported`);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

const g = globalThis as { __countersignAuthStore?: AuthStore };
/** The server's store: SQLite at COUNTERSIGN_DB when set (#368), else the dev file COUNTERSIGN_AUTH_FILE or web/.data/auth.json. */
export const authStore = () => (g.__countersignAuthStore ??= (() => {
  const file = process.env.COUNTERSIGN_AUTH_FILE ?? path.join(process.cwd(), ".data", "auth.json");
  if (!process.env.COUNTERSIGN_DB) return fileAuthStore(file);
  const db = openDb(process.env.COUNTERSIGN_DB);
  const store = sqliteAuthStore(db);
  importAuthFile(db, store, file);
  return store;
})());
export const setAuthStore = (s: AuthStore | undefined) => void (g.__countersignAuthStore = s);
