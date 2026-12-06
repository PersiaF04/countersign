// @vitest-environment node
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it, vi } from "vitest";

// @ts-expect-error plain-JS server CLI, no types
import { createInvite, defaultDb, defaultFile } from "../../scripts/invite.mjs";
import { openDb, type Db } from "../caseStoreSqlite";
import { authStore, fileAuthStore, importAuthFile, MAX_CHALLENGES, memoryAuthStore, setAuthStore, sha256, type AuthStore } from "./store";
import { sqliteAuthStore } from "./storeSqlite";
import { CHALLENGE_TTL_MS } from "./types";

const now = new Date("2026-12-06T12:00:00Z");
const later = (ms: number) => new Date(now.getTime() + ms);
const HOUR = 3_600_000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cs-auth-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("auth store and invite CLI", () => {
  it("prints a link whose token the store finds once, by hash only", () => {
    const file = path.join(dir, "auth.json");
    const { link } = createInvite({ file, firm: "acme", role: "owner", origin: "https://cs.test/", now });
    const token = new URL(link).searchParams.get("token")!;
    expect(link.startsWith("https://cs.test/invite?token=")).toBe(true);
    expect(fs.readFileSync(file, "utf8")).not.toContain(token);
    const store = fileAuthStore(file);
    expect(store.findInvite(sha256(token), now)).toMatchObject({ firmId: "acme", role: "owner" });
    expect(store.useInvite(sha256(token), now)).toBeDefined();
    expect(store.useInvite(sha256(token), now)).toBeUndefined();
    expect(fileAuthStore(file).findInvite(sha256(token), now)).toBeUndefined();
  });

  it("rejects an expired invite and bad arguments", () => {
    const file = path.join(dir, "auth.json");
    const token = new URL(createInvite({ file, firm: "acme", role: "reviewer", origin: "http://x", now }).link).searchParams.get("token")!;
    expect(fileAuthStore(file).useInvite(sha256(token), later(25 * HOUR))).toBeUndefined();
    expect(() => createInvite({ file, firm: "acme", role: "admin", origin: "http://x" })).toThrow(/role/);
    expect(() => createInvite({ file, firm: "../b", role: "owner", origin: "http://x" })).toThrow(/firm/);
  });

  it("reads a relative COUNTERSIGN_AUTH_FILE or COUNTERSIGN_DB from web/, wherever the CLI runs", () => {
    vi.stubEnv("COUNTERSIGN_AUTH_FILE", ".data/x.json");
    expect(defaultFile()).toBe(path.resolve(process.cwd(), ".data/x.json"));
    expect(defaultDb()).toBeUndefined();
    vi.stubEnv("COUNTERSIGN_DB", ".data/x.db");
    expect(defaultDb()).toBe(path.resolve(process.cwd(), ".data/x.db"));
    vi.unstubAllEnvs();
  });

  it("with COUNTERSIGN_DB the server uses SQLite, not the JSON file, and reads the CLI's invites", () => {
    vi.stubEnv("COUNTERSIGN_DB", ":memory:");
    vi.stubEnv("COUNTERSIGN_AUTH_FILE", path.join(dir, "unused.json"));
    setAuthStore(undefined);
    authStore().putUser({ id: "a", firmId: "acme", name: "Ann", role: "owner", createdAt: now.toISOString() });
    expect(authStore().getUser("a")?.name).toBe("Ann");
    expect(fs.existsSync(path.join(dir, "unused.json"))).toBe(false);
    setAuthStore(undefined);
    vi.unstubAllEnvs();
    const db = path.join(dir, "new-dir", "shared.db"); // the CLI creates a missing directory
    const token = new URL(createInvite({ db, firm: "acme", role: "owner", origin: "http://x", now }).link).searchParams.get("token")!;
    dbs.push(openDb(db));
    expect(sqliteAuthStore(dbs.at(-1)!).useInvite(sha256(token), now)).toMatchObject({ firmId: "acme", role: "owner" });
  });

  it("copies an existing JSON auth file into SQLite once, so passkeys and sessions survive the upgrade", () => {
    const file = path.join(dir, "upgrade.json");
    const old = fileAuthStore(file);
    old.putUser({ id: "a", firmId: "acme", name: "Ann", role: "owner", createdAt: now.toISOString() });
    old.putCredential({ id: "k", userId: "a", publicKey: "pk", counter: 3 });
    old.putSession({ tokenHash: "h", userId: "a", firmId: "acme", expiresAt: later(HOUR).toISOString() });
    old.appendAudit({ id: "1", at: now.toISOString(), firmId: "acme", userId: "a", action: "sign_in", target: "a" });
    const db = path.join(dir, "upgrade.db");
    dbs.push(openDb(db), openDb(db));
    const [a, b] = dbs.slice(-2);
    const s = sqliteAuthStore(a);
    s.putUser({ id: "a", firmId: "acme", name: "Ann", role: "owner", createdAt: now.toISOString() }); // already there: skipped
    importAuthFile(a, s, file);
    expect([s.getUser("a")?.name, s.getCredential("k")?.counter, s.getSession("h", now)?.userId]).toEqual(["Ann", 3, "a"]);
    expect(s.listAudit("acme").map((r) => r.id)).toEqual(["1"]);
    expect([fs.existsSync(file), fs.existsSync(`${file}.imported`)]).toEqual([false, true]);
    // A second worker starting later imports nothing, so a signed-out session stays gone.
    s.deleteSession("h");
    importAuthFile(b, sqliteAuthStore(b), file);
    expect(s.getSession("h", now)).toBeUndefined();
  });

  // #368: the CLI and the server each rewrote the whole JSON file, so the later rename dropped the other's change.
  it("loses no write when CLI runs and the server write the SQLite store at once", async () => {
    const db = path.join(dir, "race.db");
    dbs.push(openDb(db));
    const server = sqliteAuthStore(dbs.at(-1)!);
    const env = { ...process.env, COUNTERSIGN_DB: db };
    const cli = () => promisify(execFile)(process.execPath, ["scripts/invite.mjs", "--firm", "acme", "--role", "reviewer"], { env });
    const runs = Array.from({ length: 6 }, cli);
    for (let i = 0; i < 40; i++) {
      server.putInvite({ tokenHash: `s${i}`, firmId: "acme", role: "preparer", createdBy: "a", expiresAt: later(HOUR).toISOString(), usedAt: null });
      await new Promise((r) => setImmediate(r));
    }
    const tokens = (await Promise.all(runs)).map(({ stdout }) => new URL(stdout.split("\n")[0]).searchParams.get("token")!);
    for (const t of tokens) expect(server.findInvite(sha256(t), new Date())).toMatchObject({ role: "reviewer" });
    for (let i = 0; i < 40; i++) expect(server.findInvite(`s${i}`, now)).toBeDefined();
  }, 30_000);
});

// The same AuthStore contract runs on every adapter (#368).
const dbs: Db[] = [];
afterAll(() => dbs.forEach((db) => db.close()));
const ADAPTERS: [string, () => AuthStore][] = [
  ["memory", () => memoryAuthStore()],
  ["file", () => fileAuthStore(path.join(dir, `${Math.random()}.json`))],
  ["sqlite", () => {
    dbs.push(openDb(":memory:"));
    return sqliteAuthStore(dbs.at(-1)!);
  }],
];

describe.each(ADAPTERS)("AuthStore contract: %s", (_, fresh) => {
  it("finds an invite by hash and uses it once, unexpired", () => {
    const s = fresh();
    s.putInvite({ tokenHash: "t", firmId: "acme", role: "owner", createdBy: null, expiresAt: later(HOUR).toISOString(), usedAt: null });
    expect(s.findInvite("t", now)).toMatchObject({ firmId: "acme", role: "owner" });
    expect(s.useInvite("t", later(2 * HOUR))).toBeUndefined();
    expect(s.useInvite("t", now)?.usedAt).toBe(now.toISOString());
    expect(s.useInvite("t", now)).toBeUndefined();
    expect(s.findInvite("t", now)).toBeUndefined();
  });

  it("keeps a passkey and moves its counter", () => {
    const s = fresh();
    s.putCredential({ id: "k", userId: "a", publicKey: "pk", counter: 0, transports: ["internal"] });
    s.setCounter("k", 7);
    expect(s.getCredential("k")).toEqual({ id: "k", userId: "a", publicKey: "pk", counter: 7, transports: ["internal"] });
    expect(s.getCredential("nope")).toBeUndefined();
  });

  it("keeps unfinished challenges bounded: expired ones go, then the oldest", () => {
    const s = fresh();
    const at = (ms: number) => ({ kind: "login" as const, expiresAt: later(ms).toISOString() });
    s.putChallenge({ challenge: "old", ...at(0) });
    s.putChallenge({ challenge: "new", ...at(CHALLENGE_TTL_MS + 1) });
    expect(s.takeChallenge("old", later(-1))).toBeUndefined();
    for (let i = 0; i < MAX_CHALLENGES; i++) s.putChallenge({ challenge: `c${i}`, ...at(CHALLENGE_TTL_MS) });
    expect(s.takeChallenge("new", now)).toBeUndefined();
    expect(s.takeChallenge(`c${MAX_CHALLENGES - 1}`, now)).toBeDefined();
  }, 30_000); // the file adapter rewrites its file 1000 times

  it("hands a challenge out once, lists by firm and drops what has expired", () => {
    const s = fresh();
    s.putChallenge({ challenge: "c1", kind: "login", expiresAt: later(HOUR).toISOString() });
    expect(s.takeChallenge("c1", now)?.kind).toBe("login");
    expect(s.takeChallenge("c1", now)).toBeUndefined();
    s.putChallenge({ challenge: "c2", kind: "login", expiresAt: later(HOUR).toISOString() });
    expect(s.takeChallenge("c2", later(2 * HOUR))).toBeUndefined();
    s.putUser({ id: "a", firmId: "A", name: "Ann", role: "owner", createdAt: now.toISOString() });
    s.appendAudit({ id: "1", at: now.toISOString(), firmId: "A", userId: "a", action: "sign_in", target: "a" });
    s.appendAudit({ id: "2", at: now.toISOString(), firmId: "A", userId: "a", action: "decision", target: "deal" });
    expect(s.listUsers("B")).toEqual([]);
    expect(s.listAudit("A").map((r) => r.id)).toEqual(["2", "1"]);
    s.putSession({ tokenHash: "h", userId: "a", firmId: "A", expiresAt: later(HOUR).toISOString() });
    expect(s.getSession("h", now)?.userId).toBe("a");
    expect(s.getSession("h", later(2 * HOUR))).toBeUndefined();
    expect(s.getUser("a")?.name).toBe("Ann");
    s.deleteSession("h");
    expect(s.getSession("h", now)).toBeUndefined();
  });
});
