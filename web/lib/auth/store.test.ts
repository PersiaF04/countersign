// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// @ts-expect-error plain-JS server CLI, no types
import { createInvite, defaultFile } from "../../scripts/invite.mjs";
import { fileAuthStore, MAX_CHALLENGES, memoryAuthStore, sha256 } from "./store";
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

  it("reads a relative COUNTERSIGN_AUTH_FILE from web/, wherever the CLI runs", () => {
    vi.stubEnv("COUNTERSIGN_AUTH_FILE", ".data/x.json");
    expect(defaultFile()).toBe(path.resolve(process.cwd(), ".data/x.json"));
    vi.unstubAllEnvs();
  });

  it("keeps unfinished challenges bounded: expired ones go, then the oldest", () => {
    const s = memoryAuthStore();
    const at = (ms: number) => ({ kind: "login" as const, expiresAt: later(ms).toISOString() });
    s.putChallenge({ challenge: "old", ...at(0) });
    s.putChallenge({ challenge: "new", ...at(CHALLENGE_TTL_MS + 1) });
    expect(s.takeChallenge("old", later(-1))).toBeUndefined();
    for (let i = 0; i < MAX_CHALLENGES; i++) s.putChallenge({ challenge: `c${i}`, ...at(CHALLENGE_TTL_MS) });
    expect(s.takeChallenge("new", now)).toBeUndefined();
    expect(s.takeChallenge(`c${MAX_CHALLENGES - 1}`, now)).toBeDefined();
  });

  it("hands a challenge out once, lists by firm and drops what has expired", () => {
    const s = memoryAuthStore();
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
  });
});
