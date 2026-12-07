// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signClientLink, verifyClientLink } from "../../../lib/auth/clientLink";
import { memoryAuthStore, setAuthStore } from "../../../lib/auth/store";
import { CASES } from "../../../lib/cases";
import { firm } from "../../../lib/firm";
import { POST as decide } from "../decisions/route";
import { GET as clientCase, POST as clientReply } from "./route";

const [A, B] = CASES;
const link = (c = A, ttl?: number, now?: number) => signClientLink({ firm: firm.id, client: c.client.id, case: c.id }, ttl, now);
const post = (url: string, body: unknown, token?: string) => new Request(`https://cs.test${url}`, {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
});
const reply = (body: unknown, token?: string) => clientReply(post("/api/client-reply", body, token));
const get = (token?: string) => clientCase(new Request("https://cs.test/api/client-reply", { headers: token ? { authorization: `Bearer ${token}` } : {} }));
let store: ReturnType<typeof memoryAuthStore>;

beforeEach(() => {
  vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SECRET", "s".repeat(32));
  setAuthStore((store = memoryAuthStore()));
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("signed client links", () => {
  it("rejects an expired, tampered, over-long or unsigned link", () => {
    expect(verifyClientLink(link(A, 1000, Date.now() - 2000))).toEqual({ error: "link has expired" });
    const [part, sig] = link().split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(part, "base64url").toString()), case: B.id })).toString("base64url");
    expect(verifyClientLink(`${forged}.${sig}`)).toEqual({ error: "link signature does not match" });
    expect(verifyClientLink(link(A, 30 * 86_400_000, Date.now() + 86_400_000))).toEqual({ error: "link lasts longer than 7 days" });
    vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SECRET", "");
    expect(() => link()).toThrow(/not set/);
  });

  it("GET returns the one case the link claims, for any client id (#533)", async () => {
    const res = await get(link());
    expect(res.status).toBe(200);
    const { case: kase } = await res.json();
    expect(kase.id).toBe(A.id);
    expect(kase.client.id).toBe(A.client.id);
    expect(kase.raw).toBeUndefined();
  });

  it("GET never shows a link holder the firm's alerts, cant-tell notes or unused figures", async () => {
    const flagged = CASES.find((c) => c.alerts.length > 0) ?? A;
    const kase = (await (await get(link(flagged))).json()).case;
    const body = JSON.stringify(kase);
    for (const a of flagged.alerts) {
      if (a.title) expect(body).not.toContain(a.title);
      if (a.detail) expect(body).not.toContain(a.detail);
    }
    for (const t of flagged.cantTell) expect(body).not.toContain(t);
    expect(kase.cantTell).toEqual([]);
    const shown = flagged.verdict.figures as unknown as string[];
    expect(kase.figures.every((f: { id: string }) => shown.includes(f.id))).toBe(true);
    expect(kase.alerts.every((a: { payment_held?: boolean }) => a.payment_held === true)).toBe(true);
  });

  it("GET refuses a missing, tampered or expired link, and a link for a case this server doesn't hold", async () => {
    expect((await get()).status).toBe(401);
    expect((await get(`${link()}x`)).status).toBe(401);
    expect((await get(link(A, 1000, Date.now() - 2000))).status).toBe(401);
    const gone = signClientLink({ firm: firm.id, client: "no-such-client", case: "no-such-case" });
    expect((await get(gone)).status).toBe(404);
    const otherClient = signClientLink({ firm: firm.id, client: "someone-else", case: A.id });
    expect((await get(otherClient)).status).toBe(404);
  });

  describe("with COUNTERSIGN_AUTH=1", () => {
    beforeEach(() => vi.stubEnv("COUNTERSIGN_AUTH", "1"));

    it("logs the client's answer as a client message and audits it", async () => {
      const res = await reply({ note: "Yes, the van is mine", text: "ignored" }, link());
      expect(res.status).toBe(200);
      const { decision } = await res.json();
      expect(decision).toMatchObject({ item: `question:${A.id}`, action: "client_reply", by: A.client.contact, note: "Yes, the van is mine" });
      expect(decision.text).toBeUndefined();
      const lower = new Request("https://cs.test/api/client-reply", { method: "POST", body: '{"note":"x"}', headers: { authorization: `bearer  ${link()}` } });
      expect((await clientReply(lower)).status).toBe(200);
      expect(store.listAudit(firm.id)[0]).toMatchObject({ userId: `client:${A.client.id}`, action: "client_reply", target: `question:${A.id}` });
    });

    it("rejects a missing, expired or tampered link and another case's question", async () => {
      expect((await reply({ note: "hi" })).status).toBe(401);
      expect((await reply({ note: "hi" }, link(A, 1000, Date.now() - 2000))).status).toBe(401);
      expect((await reply({ note: "hi" }, `${link()}x`)).status).toBe(401);
      expect((await reply({ note: "hi", item: `question:${B.id}` }, link())).status).toBe(403);
    });

    it("answers more than once by default", async () => {
      const t = link();
      expect((await reply({ note: "one" }, t)).status).toBe(200);
      expect((await reply({ note: "two" }, t)).status).toBe(200);
    });

    // #448: memory and SQLite stores; a used link is remembered per firm and survives a reopened database.
    describe.each([["memory", ""], ["sqlite", ":memory:"]])("single-use links on %s", (_, db) => {
      beforeEach(() => {
        for (const [k, v] of [["COUNTERSIGN_CLIENT_LINK_SINGLE_USE", "1"], ["KV_REST_API_URL", ""], ["COUNTERSIGN_DB", db]]) vi.stubEnv(k, v);
      });

      it("takes one reply per link, then answers 410; a refused request doesn't spend it", async () => {
        const t = link(A, 60_000);
        expect((await reply({ note: "" }, t)).status).toBe(400);
        expect((await reply({ note: "first" }, t)).status).toBe(200);
        const again = await reply({ note: "second" }, t);
        expect(again.status).toBe(410);
        expect((await again.json()).error).toMatch(/already been used/);
        expect((await reply({ note: "other link" }, link(A, 120_000))).status).toBe(200);
      });

      it("keeps used links per firm", async () => {
        const { claimClientLink } = await import("../../../lib/clientLinkUse");
        const exp = Date.now() + 60_000;
        expect(await claimClientLink("firm-a", "tok", exp)).toBe(true);
        expect(await claimClientLink("firm-b", "tok", exp)).toBe(true);
        expect(await claimClientLink("firm-a", "tok", exp)).toBe(false);
      });
    });

    it("gives the link back when the reply can't be logged, and refuses memory-only claims in production", async () => {
      vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SINGLE_USE", "1");
      vi.stubEnv("COUNTERSIGN_DB", "");
      vi.stubEnv("KV_REST_API_URL", "https://kv.test");
      vi.stubEnv("KV_REST_API_TOKEN", "t");
      const kv = new Map<string, string>();
      let lpush = async () => new Response("down", { status: 500 });
      vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
        const [cmd, key] = JSON.parse(String(init.body));
        if (cmd === "LPUSH") return lpush();
        const result = cmd === "SET" ? (kv.has(key) ? null : (kv.set(key, "1"), "OK")) : (kv.delete(key), 1);
        return Response.json({ result });
      });
      const t = link(A, 300_000);
      expect(await (await reply({ note: "lost" }, t)).json()).toMatchObject({ persisted: false });
      expect(kv.size).toBe(0);
      // A timeout may have saved it: the link stays spent rather than risk a second reply.
      lpush = async () => { throw new Error("The operation was aborted due to timeout"); };
      expect(await (await reply({ note: "maybe" }, t)).json()).toMatchObject({ persisted: false });
      expect(kv.size).toBe(1);
      vi.unstubAllGlobals();
      vi.stubEnv("KV_REST_API_URL", "");
      vi.stubEnv("NODE_ENV", "production");
      expect((await reply({ note: "x" }, t)).status).toBe(503);
    });

    it("refuses a countersign decision made with a client link (403)", async () => {
      expect((await decide(post("/api/decisions", { item: `question:${A.id}`, action: "approve" }, link()))).status).toBe(403);
    });
  });

  it("leaves the client page's /api/decisions post unchanged with auth off", async () => {
    const res = await decide(post("/api/decisions", { item: `question:${A.id}`, action: "edit", by: "Sam", note: "hi" }));
    expect(res.status).toBe(200);
    expect((await res.json()).decision).toMatchObject({ item: `question:${A.id}`, action: "edit", note: "hi" });
  });
});
