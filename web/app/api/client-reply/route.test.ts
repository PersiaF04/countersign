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

  it("GET returns the reply surface the link claims — question only, no figures (#533)", async () => {
    const res = await get(link());
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.case.id).toBe(A.id);
    expect(j.case.title).toBe(A.title);
    expect(j.client).toMatchObject({ id: A.client.id, name: A.client.name });
    expect(j.firm.name).toBe(firm.name);
    expect(j.expires).toMatch(/^\d{4}-/);
    // The auth contract is "question only: no figures, no countersign" — none of these may leave the server.
    expect(j.case.figures).toBeUndefined();
    expect(j.case.alerts).toBeUndefined();
    expect(j.case.verdict).toBeUndefined();
    expect(j.case.raw).toBeUndefined();
    expect(j.case.ask).toBeUndefined();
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
