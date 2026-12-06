// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CLIENT_LINK_MAX_MS, signClientLink } from "../../../lib/auth/clientLink";
import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import type { Role } from "../../../lib/auth/types";
import { CASES } from "../../../lib/cases";
import { firm } from "../../../lib/firm";
import { POST as clientReply } from "../client-reply/route";
import { POST as issue } from "./route";

const [A, B] = CASES.filter((c, i, all) => all.findIndex((d) => d.client.id === c.client.id) === i);
const ask = (who: string | undefined, body: unknown, extra: Record<string, string> = {}) => issue(new Request("https://cs.test/api/client-links", {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...(who && { cookie: `__Host-cs_session=${who}` }), ...extra },
}));
const forA = { client: A.client.id, case: A.id };
let store: ReturnType<typeof memoryAuthStore>;

beforeEach(() => {
  store = memoryAuthStore();
  const add = (token: string, firmId: string, role: Role) => {
    store.putUser({ id: token, firmId, name: `${role} ${token}`, role, createdAt: "" });
    store.putSession({ tokenHash: sha256(token), userId: token, firmId, expiresAt: "2999-01-01T00:00:00Z" });
  };
  add("own", firm.id, "owner");
  add("rev", firm.id, "reviewer");
  add("prep", firm.id, "preparer");
  add("other", "firm-b", "owner");
  setAuthStore(store);
  vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SECRET", "s".repeat(32));
  vi.stubEnv("COUNTERSIGN_ORIGIN", "https://app.countersign.test/");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("POST /api/client-links", () => {
  it("calls guard()", () => {
    expect(fs.readFileSync(path.join(process.cwd(), "app", "api", "client-links", "route.ts"), "utf8")).toMatch(/\bguard\(req, "issueClientLink", true\)/);
  });

  it("answers 404 with the reason while sign-in is off", async () => {
    const res = await ask(undefined, forA);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/COUNTERSIGN_AUTH/);
  });

  describe("with COUNTERSIGN_AUTH=1", () => {
    beforeEach(() => vi.stubEnv("COUNTERSIGN_AUTH", "1"));

    it("lets an owner or reviewer issue a link, never a preparer or nobody", async () => {
      expect((await ask(undefined, forA)).status).toBe(401);
      expect((await ask("prep", forA)).status).toBe(403);
      expect((await ask("own", forA)).status).toBe(200);
      expect((await ask("rev", forA)).status).toBe(200);
      expect((await ask(undefined, forA, { authorization: `Bearer ${signClientLink({ firm: firm.id, ...forA })}` })).status).toBe(403);
    });

    it("hides another firm's cases and unknown or mismatched cases (404)", async () => {
      expect((await ask("other", forA)).status).toBe(404);
      expect((await ask("rev", { client: A.client.id, case: "no-such-case" })).status).toBe(404);
      expect((await ask("rev", { client: B.client.id, case: A.id })).status).toBe(404);
      expect((await ask("rev", { client: A.client.id })).status).toBe(400);
    });

    it("issues a link at the configured origin that /api/client-reply accepts, and audits it", async () => {
      const res = await ask("rev", forA, { host: "evil.test", "x-forwarded-host": "evil.test" });
      const { url, expires } = await res.json();
      expect(url.startsWith(`https://app.countersign.test/client/${A.client.id}#case=${A.id}&link=`)).toBe(true);
      const ms = Date.parse(expires) - Date.now();
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(CLIENT_LINK_MAX_MS);
      const token = new URLSearchParams(new URL(url).hash.slice(1)).get("link");
      const reply = await clientReply(new Request("https://cs.test/api/client-reply", {
        method: "POST", body: JSON.stringify({ note: "Yes" }), headers: { authorization: `Bearer ${token}` },
      }));
      expect(reply.status).toBe(200);
      expect(store.listAudit(firm.id).map((r) => r.action)).toContain("client_link_issued");
      expect(store.listAudit(firm.id).find((r) => r.action === "client_link_issued"))
        .toMatchObject({ userId: "rev", target: `question:${A.id}`, detail: `client:${A.client.id}` });
    });

    it("answers 503 when the public origin or the signing secret is missing", async () => {
      vi.stubEnv("COUNTERSIGN_ORIGIN", "");
      expect((await ask("rev", forA)).status).toBe(503);
      vi.stubEnv("COUNTERSIGN_ORIGIN", "https://app.countersign.test");
      vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SECRET", "");
      expect((await ask("rev", forA)).status).toBe(503);
    });

    it("answers 503 for single-use links in production with nowhere to remember them (#448)", async () => {
      for (const [k, v] of [["COUNTERSIGN_CLIENT_LINK_SINGLE_USE", "1"], ["NODE_ENV", "production"], ["COUNTERSIGN_DB", ""], ["KV_REST_API_URL", ""]]) vi.stubEnv(k, v);
      const res = await ask("rev", forA);
      expect(res.status).toBe(503);
      expect((await res.json()).error).toMatch(/COUNTERSIGN_DB or KV/);
    });
  });
});
