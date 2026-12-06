// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256, type AuthStore } from "../../lib/auth/store";
import type { Role } from "../../lib/auth/types";
import { firm } from "../../lib/firm";
import { GET as auditLog } from "./audit/route";
import { POST as invite } from "./auth/invites/route";
import { GET as team } from "./auth/team/route";
import { POST as decide } from "./decisions/route";
import { POST as readReceipt } from "./receipt-read/route";

const as = (who: string, init: RequestInit = {}) => new Request("https://cs.test/api/x", { ...init, headers: { cookie: `__Host-cs_session=${who}` } });
const json = (who: string, body: unknown) => as(who, { method: "POST", body: JSON.stringify(body) });
const receipt = (who: string) => {
  const form = new FormData();
  form.set("file", new File(["%PDF-1.4"], "till-0412.pdf", { type: "application/pdf" }));
  return as(who, { method: "POST", body: form });
};
let store: AuthStore;

beforeEach(() => {
  store = memoryAuthStore();
  const add = (token: string, firmId: string, role: Role) => {
    store.putUser({ id: token, firmId, name: token, role, createdAt: "" });
    store.putSession({ tokenHash: sha256(token), userId: token, firmId, expiresAt: "2999-01-01T00:00:00Z" });
  };
  add("own", firm.id, "owner");
  add("rev", firm.id, "reviewer");
  add("prep", firm.id, "preparer");
  add("ownB", "firm-b", "owner");
  setAuthStore(store);
  vi.stubEnv("ANTHROPIC_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("audit log, invites and team with COUNTERSIGN_AUTH=1", () => {
  beforeEach(() => vi.stubEnv("COUNTERSIGN_AUTH", "1"));

  it("records each decision and upload against the signed-in user, per firm", async () => {
    expect((await decide(json("rev", { item: "deal", action: "approve" }))).status).toBe(200);
    expect((await readReceipt(receipt("prep"))).status).toBe(200);
    const { rows } = await (await auditLog(as("own"))).json();
    expect(rows.map((r: { action: string; userId: string; target: string }) => [r.action, r.userId, r.target]))
      .toEqual([["upload", "prep", "till-0412.pdf"], ["decision", "rev", "deal"]]);
    expect((await (await auditLog(as("ownB"))).json()).rows).toEqual([]);
    expect((await auditLog(as("rev"))).status).toBe(403);
  });

  it("lets an owner invite to their own firm only, once per link", async () => {
    const res = await invite(json("own", { role: "reviewer", firmId: "firm-b" }));
    const { link, role } = await res.json();
    expect(role).toBe("reviewer");
    const token = new URL(link).searchParams.get("token")!;
    expect(store.findInvite(sha256(token), new Date())).toMatchObject({ firmId: firm.id, role: "reviewer", createdBy: "own" });
    expect((await invite(json("rev", { role: "owner" }))).status).toBe(403);
    expect((await invite(json("own", { role: "admin" }))).status).toBe(400);
    expect(store.listAudit(firm.id)[0]).toMatchObject({ action: "invite", target: "reviewer" });
  });

  it("pages the log so the oldest row stays reachable", async () => {
    for (let i = 0; i < 501; i++) store.appendAudit({ id: `r${i}`, at: "", firmId: firm.id, userId: "own", action: "sign_in", target: "own" });
    const first = await (await auditLog(as("own"))).json();
    expect([first.rows.length, first.next]).toEqual([500, 500]);
    const last = await (await auditLog(new Request("https://cs.test/api/audit?offset=500", { headers: { cookie: "__Host-cs_session=own" } }))).json();
    expect(last).toEqual({ rows: [expect.objectContaining({ id: "r0" })] });
  });

  it("lists only the caller's firm as the team", async () => {
    const { members } = await (await team(as("rev"))).json();
    expect(members.map((m: { id: string }) => m.id).sort()).toEqual(["own", "prep", "rev"]);
    expect((await team(as("prep"))).status).toBe(403);
  });
});

describe("with COUNTERSIGN_AUTH off", () => {
  it("keeps no audit rows and serves no log", async () => {
    await decide(new Request("https://cs.test/api/decisions", { method: "POST", body: JSON.stringify({ item: "deal", action: "approve" }) }));
    expect(store.listAudit(firm.id)).toEqual([]);
    expect((await auditLog(new Request("https://cs.test/api/audit"))).status).toBe(404);
  });
});
