// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../lib/auth/store";
import type { Role } from "../../lib/auth/types";
import { CASES } from "../../lib/cases";
import { firm } from "../../lib/firm";
import { GET as oneCase } from "./cases/[id]/route";
import { GET as cases } from "./cases/route";
import { GET as decisions, POST as decide } from "./decisions/route";
import { POST as voiceReply } from "./voice-reply/route";

// The Twilio webhook proves the caller by its signature (and is off without TWILIO_AUTH_TOKEN).
// The client reply route proves the caller by its signed client link (#400).
const OWN_CHECK = ["whatsapp/route.ts", "client-reply/route.ts"];
const routes = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? routes(path.join(dir, e.name)) : e.name === "route.ts" ? [path.join(dir, e.name)] : []));

const as = (who?: string, url = "https://cs.test/api/cases", init: RequestInit = {}) =>
  new Request(url, { ...init, headers: { "content-type": "application/json", ...(who && { cookie: `__Host-cs_session=${who}` }) } });
const decision = (who?: string) => as(who, "https://cs.test/api/decisions", { method: "POST", body: JSON.stringify({ item: "deal", action: "approve", by: "Spoofed" }) });
const ID = CASES[0].id;
const one = (who?: string) => oneCase(as(who), { params: Promise.resolve({ id: ID }) });

beforeEach(() => {
  const store = memoryAuthStore();
  const add = (token: string, firmId: string, role: Role) => {
    store.putUser({ id: token, firmId, name: `${role} ${token}`, role, createdAt: "" });
    store.putSession({ tokenHash: sha256(token), userId: token, firmId, expiresAt: "2999-01-01T00:00:00Z" });
  };
  add("rev", firm.id, "reviewer");
  add("prep", firm.id, "preparer");
  add("other", "firm-b", "owner");
  setAuthStore(store);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("route guard", () => {
  it("guards every /api route outside /api/auth", () => {
    const dir = path.join(process.cwd(), "app", "api");
    const unguarded = routes(dir).map((f) => path.relative(dir, f).replaceAll("\\", "/"))
      .filter((f) => !f.startsWith("auth/") && !OWN_CHECK.includes(f) && !/\bguard\(req/.test(fs.readFileSync(path.join(dir, f), "utf8")));
    expect(unguarded).toEqual([]);
  });

  it("leaves every route open while COUNTERSIGN_AUTH is off", async () => {
    expect((await (await cases(as())).json()).length).toBe(CASES.length);
    expect((await one()).status).toBe(200);
  });

  describe("with COUNTERSIGN_AUTH=1", () => {
    beforeEach(() => vi.stubEnv("COUNTERSIGN_AUTH", "1"));

    it("answers 401 without a session", async () => {
      expect((await cases(as())).status).toBe(401);
      expect((await decide(decision())).status).toBe(401);
      expect((await cases(as("forged"))).status).toBe(401);
      expect((await voiceReply(as(undefined, "https://cs.test/api/voice-reply", { method: "POST", body: "{}" }))).status).toBe(401);
    });

    it("refuses a preparer's countersign with 403 and signs a reviewer's as them", async () => {
      expect((await decide(decision("prep"))).status).toBe(403);
      const res = await decide(decision("rev"));
      expect(res.status).toBe(200);
      expect((await res.json()).decision.by).toBe("reviewer rev");
    });

    it("never shows firm A's cases or decisions to firm B", async () => {
      expect((await (await cases(as("rev"))).json()).length).toBe(CASES.length);
      expect(await (await cases(as("other"))).json()).toEqual([]);
      expect((await one("other")).status).toBe(404);
      expect((await (await decisions(as("other"))).json()).decisions).toEqual([]);
      expect((await decide(decision("other"))).status).toBe(404);
    });

    it("lets n8n read cases with the service token, never countersign", async () => {
      vi.stubEnv("COUNTERSIGN_SERVICE_TOKEN", "svc-secret");
      vi.stubEnv("COUNTERSIGN_SERVICE_FIRM", firm.id);
      const svc = (url: string, init: RequestInit = {}) => new Request(url, { ...init, headers: { authorization: "Bearer svc-secret" } });
      expect((await cases(svc("https://cs.test/api/cases"))).status).toBe(200);
      expect((await decide(svc("https://cs.test/api/decisions", { method: "POST", body: "{}" }))).status).toBe(403);
      expect((await cases(new Request("https://cs.test/api/cases", { headers: { authorization: "Bearer nope" } }))).status).toBe(401);
    });
  });
});
