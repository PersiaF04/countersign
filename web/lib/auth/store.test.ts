// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// @ts-expect-error plain-JS server CLI, no types
import { createInvite } from "../../scripts/invite.mjs";
import { fileAuthStore, memoryAuthStore, sha256 } from "./store";

const now = new Date("2026-12-06T12:00:00Z");
const later = (ms: number) => new Date(now.getTime() + ms);
const HOUR = 3_600_000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cs-auth-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("invite CLI and the file store", () => {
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
});

describe("memory store", () => {
  it("hands a challenge out once and never after it expires", () => {
    const s = memoryAuthStore();
    s.putChallenge({ challenge: "c1", kind: "login", expiresAt: later(HOUR).toISOString() });
    s.putChallenge({ challenge: "c2", kind: "login", expiresAt: later(HOUR).toISOString() });
    expect(s.takeChallenge("c1", now)?.kind).toBe("login");
    expect(s.takeChallenge("c1", now)).toBeUndefined();
    expect(s.takeChallenge("c2", later(2 * HOUR))).toBeUndefined();
  });

  it("lists users and audit rows by firm, sessions until they expire", () => {
    const s = memoryAuthStore();
    s.putUser({ id: "a", firmId: "A", name: "Ann", role: "owner", createdAt: now.toISOString() });
    s.putUser({ id: "b", firmId: "B", name: "Bo", role: "owner", createdAt: now.toISOString() });
    s.appendAudit({ id: "1", at: now.toISOString(), firmId: "A", userId: "a", action: "sign_in", target: "a" });
    s.appendAudit({ id: "2", at: now.toISOString(), firmId: "A", userId: "a", action: "decision", target: "deal" });
    expect(s.listUsers("A").map((u) => u.id)).toEqual(["a"]);
    expect(s.listAudit("A").map((r) => r.id)).toEqual(["2", "1"]);
    expect(s.listAudit("B")).toEqual([]);
    s.putSession({ tokenHash: "h", userId: "a", firmId: "A", expiresAt: later(HOUR).toISOString() });
    expect(s.getSession("h", now)?.userId).toBe("a");
    expect(s.getSession("h", later(2 * HOUR))).toBeUndefined();
  });
});
