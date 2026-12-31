import replay from "../../../public/data/replay/draft.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { list } from "../../../lib/decisionLog";
import { deliver, resetHealthCache } from "../../../lib/delivery";
import { firm } from "../../../lib/firm";
import { BAD_EXEC_ID, DELIVERED, DELIVERED_NO_EXEC } from "../../../lib/fixtures/n8nAnswers";
import { POST } from "./route";

const HOOK = "https://n8n.test/webhook/countersigned";
// A signed-in reviewer approves the replayed draft, whose figures all match the deal case.
const approve = async (body: object = {}) =>
  (await POST(new Request("https://cs.test/api/decisions", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "__Host-cs_session=rev" },
    body: JSON.stringify({ item: "deal", action: "approve", text: replay.draft, ...body }),
  }))).json();
const delivered = () => Response.json({ status: "delivered", case_id: "larkhall-deal-check" });

// n8n is healthy; the delivery webhook answers with `send`. Returns the calls made to the delivery webhook.
function n8n(send: () => Promise<Response>) {
  const sends: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (String(url).endsWith("/healthz")) return new Response("ok");
    sends.push(init);
    return send();
  }));
  return sends;
}

describe("POST /api/decisions delivery (#412)", () => {
  beforeEach(() => {
    resetHealthCache();
    (globalThis as { __deliveryClaims?: Map<string, string> }).__deliveryClaims?.clear();
    const store = memoryAuthStore();
    store.putUser({ id: "rev", firmId: firm.id, name: "Fiona", role: "reviewer", createdAt: "" });
    store.putSession({ tokenHash: sha256("rev"), userId: "rev", firmId: firm.id, expiresAt: "2999-01-01T00:00:00Z" });
    setAuthStore(store);
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    vi.stubEnv("N8N_DECISION_WEBHOOK", "");
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", HOOK);
    vi.stubEnv("N8N_DELIVERY_SECRET", "s3cret");
    vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", "-100777"); // the sample client's chat (#570)
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    setAuthStore(undefined);
  });

  it("is not_sent with the reason when delivery isn't ready", async () => {
    vi.stubEnv("N8N_DELIVERY_WEBHOOK", "");
    const sends = n8n(async () => delivered());
    const out = await approve();
    expect(out.delivery).toEqual({ state: "not_sent", reason: "Sending isn't set up yet: the delivery service isn't connected" });
    expect(out.decision.delivery).toEqual(out.delivery);
    expect(sends).toHaveLength(0);
  });

  it("sends the checked text with the secret and idempotency key, and says sent once n8n confirms", async () => {
    const sends = n8n(async () => delivered());
    expect((await approve()).delivery).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat" });
    expect(sends).toHaveLength(1);
    const headers = sends[0].headers as Record<string, string>;
    const p = JSON.parse(String(sends[0].body));
    expect(headers["x-countersign-secret"]).toBe("s3cret");
    expect(p).toMatchObject({ action: "approve", text: replay.draft, client_id: "larkhall", case_id: "larkhall-deal-check", channel: "telegram", chat_id: "-100777" });
    expect(p.decision_id).toMatch(/^d-[0-9a-f]{24}$/);
    expect([p.idempotency_key, headers["idempotency-key"]]).toEqual([p.decision_id, p.decision_id]);
  });

  it("is failed when the send fails or the workflow refuses it, and a deliberate retry may send", async () => {
    n8n(async () => new Response("boom", { status: 500 }));
    expect((await approve()).delivery).toEqual({ state: "failed", reason: "Not sent: the delivery service answered 500" });
    n8n(async () => Response.json({ deliver: false, reason: "no signed text" }));
    expect((await approve()).delivery).toEqual({ state: "failed", reason: "Not sent: the delivery service refused it (no signed text)" });
    n8n(async () => delivered());
    expect((await approve()).delivery.state).toBe("sent");
  });

  it("is failed on a timeout or an unconfirmed answer, and that decision is not sent again", async () => {
    let sends = n8n(async () => { throw new DOMException("timed out", "TimeoutError"); });
    expect((await approve()).delivery.reason).toMatch(/did not confirm in 8s: it may have been sent/);
    expect((await approve()).delivery.state).toBe("not_sent");
    expect(sends).toHaveLength(1);
    sends = n8n(async () => Response.json({ message: "Workflow was started" }));
    expect((await approve({ text: `${replay.draft} ` })).delivery).toEqual({ state: "failed", reason: "The delivery service did not confirm the send: check the client's chat before sending again" });
    expect((await approve({ text: `${replay.draft} ` })).delivery.state).toBe("not_sent");
    expect(sends).toHaveLength(1);
  });

  it("never posts a Telegram reply without the client's own chat (#570)", async () => {
    const sends = n8n(async () => delivered());
    const out = { decision_id: "d-570", item: "deal", client_id: "larkhall", channel: "telegram" as const, text: "Hi", by: "Fiona", at: "" };
    expect(await deliver(out, { firm: { ...firm, clientTelegramChats: {} } })).toEqual({ state: "not_sent", reason: "Not sent: the client has no Telegram chat" });
    expect(await deliver(out, { firm: { ...firm, clientTelegramChats: { larkhall: "not a chat" } } })).toMatchObject({ state: "not_sent" });
    expect(sends).toHaveLength(0);
  });

  it("names the team's test chat and a well-formed n8n execution id, never a malformed one (#580)", async () => {
    const out = (id: string) => ({ decision_id: id, item: "deal", client_id: "larkhall", channel: "telegram" as const, text: "Hi", by: "Fiona", at: "" });
    n8n(async () => Response.json(DELIVERED));
    expect(await deliver(out("d-580-1"))).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat · n8n execution fake-1" });
    n8n(async () => Response.json(DELIVERED_NO_EXEC));
    expect(await deliver(out("d-580-2"))).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat" });
    n8n(async () => Response.json(BAD_EXEC_ID));
    const bad = await deliver(out("d-580-3"));
    expect(bad).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat" });
    expect(bad.reason).not.toContain(BAD_EXEC_ID.execution_id);
    n8n(async () => Response.json(DELIVERED));
    expect(await deliver(out("d-580-4"), { firm: { ...firm, clientTelegramChats: { larkhall: "-100999" } } })).toEqual({ state: "sent", reason: "Sent by Telegram · n8n execution fake-1" });
  });

  it("sends nothing when the text was dropped by the figure re-check", async () => {
    const sends = n8n(async () => delivered());
    const out = await approve({ item: "case:larkhall-deal-check", text: "Pay Bluebell £4,234.00 today." });
    expect(out.delivery).toEqual({ state: "not_sent", reason: "Not sent: £4,234.00 matches no checked figure" });
    expect(sends).toHaveLength(0);
  });

  it("sends the same decision once", async () => {
    const sends = n8n(async () => delivered());
    expect((await approve()).delivery.state).toBe("sent");
    expect((await approve()).delivery).toEqual({ state: "not_sent", reason: "Not sent again: this reply was already sent" });
    expect(sends).toHaveLength(1);
    n8n(async () => Response.json({ error: "Could not find data table Deliveries" }));
    expect((await approve({ text: `${replay.draft} ` })).delivery).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat (its Deliveries log row was not written)" });
  });

  it("saves without sending when the button promised no send, keeping the text, even with delivery ready (#453)", async () => {
    const sends = n8n(async () => delivered());
    const out = await approve({ deliver: false });
    expect(out.delivery).toEqual({ state: "not_sent", reason: "saved without sending, as the button said" });
    expect(sends).toHaveLength(0);
    expect((await list()).decisions[0]).toMatchObject({ action: "approve", text: replay.draft, delivery: out.delivery });
    expect((await approve({ deliver: "no" })).error).toBe("deliver must be true or false");
  });

  it("never sends a resolved catch, even approved with checked text (#456)", async () => {
    const sends = n8n(async () => delivered());
    const out = await approve({ kind: "catch.resolved" });
    expect(out).not.toHaveProperty("delivery");
    expect(out.decision).toMatchObject({ action: "approve", kind: "catch.resolved" });
    expect(out.decision).not.toHaveProperty("delivery");
    expect(sends).toHaveLength(0);
    expect((await approve()).decision.kind).toBe("answer");
  });

  it("never sends with sign-in off, to a caller-supplied client that isn't the case's, or on hold", async () => {
    const sends = n8n(async () => delivered());
    expect((await approve({ client_id: "carter" })).delivery.state).toBe("not_sent");
    expect(await approve({ action: "hold" })).not.toHaveProperty("delivery");
    vi.stubEnv("COUNTERSIGN_AUTH", "");
    expect((await approve()).delivery).toEqual({ state: "not_sent", reason: "Not sent: sending needs a signed-in reviewer, and sign-in is off here" });
    expect(sends).toHaveLength(0);
  });
});
