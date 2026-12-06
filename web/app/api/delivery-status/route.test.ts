import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { resetHealthCache, SIGN_IN_TO_SEND } from "../../../lib/delivery";
import { firm } from "../../../lib/firm";
import { GET } from "./route";

const HOOK = "https://n8n.test/webhook/decision?token=secret";
const get = async (client?: string) => {
  const res = await GET(new Request(`http://localhost/api/delivery-status${client ? `?client=${client}` : ""}`));
  return { status: res.status, body: await res.json() };
};
const health = (impl: (url: string) => Promise<Response>) => {
  const f = vi.fn(impl);
  vi.stubGlobal("fetch", f);
  return f;
};

describe("GET /api/delivery-status", () => {
  beforeEach(() => {
    resetHealthCache();
    vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", "-100777"); // the sample client's chat is the TEST_CLIENT_CHAT_ID placeholder
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is not ready when the client has no channel", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    const f = health(async () => new Response("ok"));
    const { status, body } = await get("carter");
    expect(status).toBe(200);
    expect(body).toEqual({ channel: null, ready: false, reason: "Sending isn't set up for Helen yet: no channel" });
    expect(f).not.toHaveBeenCalled();
  });

  it("is not ready without the client's own Telegram chat (#570)", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", "");
    expect((await get("larkhall")).body).toEqual({ channel: "telegram", ready: false, reason: "Sending isn't set up for Maya yet: no Telegram chat" });
  });

  it("is not ready when the delivery webhook env is not set", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", "");
    const { body } = await get("larkhall");
    expect(body).toMatchObject({ channel: "telegram", ready: false });
    expect(body.reason).toMatch(/delivery service isn't connected/);
  });

  it("is not ready with only the decision-log webhook, even when n8n is healthy", async () => {
    vi.stubEnv("N8N_DECISION_WEBHOOK", HOOK);
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", "");
    health(async () => new Response("ok"));
    expect((await get("larkhall")).body).toMatchObject({ channel: "telegram", ready: false });
  });

  it("is not ready when n8n does not answer its health check, and caches that for 60s", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    const f = health(async () => { throw new TypeError("fetch failed"); });
    const { body } = await get("larkhall");
    expect(body).toEqual({ channel: "telegram", ready: false, reason: "The delivery service isn't reachable" });
    await get("larkhall");
    expect(f).toHaveBeenCalledOnce();
    expect(String(f.mock.calls[0][0])).toBe("https://n8n.test/healthz");
  });

  it("is not ready when the health check returns an error status", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    health(async () => new Response("down", { status: 503 }));
    expect((await get("larkhall")).body.ready).toBe(false);
  });

  it("is ready for a signed-in reviewer with a channel, the env and a healthy n8n, and leaks no URL or secret", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    health(async () => new Response("ok"));
    expect((await get("larkhall")).body).toEqual({ channel: "telegram", ready: false, reason: SIGN_IN_TO_SEND }); // sign-in off (#443)
    const store = memoryAuthStore();
    store.putUser({ id: "rev", firmId: firm.id, name: "Fiona", role: "reviewer", createdAt: "" });
    store.putSession({ tokenHash: sha256("rev"), userId: "rev", firmId: firm.id, expiresAt: "2999-01-01T00:00:00Z" });
    setAuthStore(store);
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    const res = await GET(new Request("https://cs.test/api/delivery-status?client=larkhall", { headers: { cookie: "__Host-cs_session=rev" } }));
    const body = await res.json();
    setAuthStore(undefined);
    expect(body).toEqual({ channel: "telegram", ready: true, reason: "Ready to send to Maya by Telegram" });
    expect(JSON.stringify(body)).not.toMatch(/n8n\.test|secret|http/);
  });

  it("refuses a missing or unknown client", async () => {
    expect((await get()).status).toBe(400);
    expect((await get("nobody")).status).toBe(404);
  });
});
