import replay from "../../../public/data/replay/draft.json";
import { kindOf, list } from "../../../lib/decisionLog";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caseById } from "../../../lib/cases";
import { signedOn } from "../../../lib/signedOn";
import { GET, POST } from "./route";

const req = (body: object) =>
  new Request("http://localhost/api/decisions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function sentWithReply(body: object) {
  vi.stubEnv("N8N_DECISION_WEBHOOK", "https://n8n.test/webhook/decision");
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 7 })));
  vi.stubGlobal("fetch", fetchMock);
  const res = await POST(req(body));
  expect(res.status).toBe(200);
  expect(fetchMock).toHaveBeenCalledOnce();
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return { p: JSON.parse(String(init.body)), out: await res.json() };
}
const sent = async (body: object) => (await sentWithReply(body)).p;

describe("POST /api/decisions webhook payload", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("carries case_id, client_id and the signed text", async () => {
    const p = await sent({ item: "case:larkhall-deal-check", action: "approve", text: "yes, signed" });
    expect(p).toMatchObject({ item: "case:larkhall-deal-check", action: "approve", case_id: "larkhall-deal-check", client_id: "larkhall", text: "yes, signed" });
  });

  it("leaves text out when none is sent", async () => {
    const p = await sent({ item: "case:larkhall-deal-check", action: "approve" });
    expect(p).not.toHaveProperty("text");
    expect(p.case_id).toBe("larkhall-deal-check");
  });

  it("forwards a draft whose figures all match the case (#165)", async () => {
    const p = await sent({ item: "deal", action: "approve", text: replay.draft });
    expect(p.text).toBe(replay.draft);
    expect(p).not.toHaveProperty("text_dropped");
  });

  it("logs the decision but drops text with a wrong £ amount", async () => {
    const text = "Please hold the Bluebell £4,234.00 payment.";
    const { p, out } = await sentWithReply({ item: "case:larkhall-deal-check", action: "hold", text });
    expect(p).not.toHaveProperty("text");
    expect(p).toMatchObject({ action: "hold", case_id: "larkhall-deal-check" });
    expect(out.textDropped).toBe("£4,234.00 matches no checked figure");
    const { decisions } = await list();
    expect(decisions[0]).toMatchObject({ item: "case:larkhall-deal-check", action: "hold", text_dropped: out.textDropped });
  });

  it("drops text quoting a figure from a different case", async () => {
    const { p, out } = await sentWithReply({ item: "case:larkhall-deal-check", action: "approve", text: "CIS owed: £5,346.00." });
    expect(p).not.toHaveProperty("text");
    expect(out.textDropped).toMatch(/£5,346\.00/);
  });

  it("refuses signed text for an unknown case without forwarding", async () => {
    vi.stubEnv("N8N_DECISION_WEBHOOK", "https://n8n.test/webhook/decision");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(req({ item: "case:nope", action: "approve", text: "yes" }));
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("derives the deal case and omits client_id when the case is unknown", async () => {
    expect(await sent({ item: "deal", action: "hold" })).toMatchObject({ case_id: "larkhall-deal-check", client_id: "larkhall" });
    const p = await sent({ item: "question:nope", action: "hold" });
    expect(p.case_id).toBe("nope");
    expect(p).not.toHaveProperty("client_id");
  });

  it("stores the figures and sources the case was signed on, and an old entry without them still reads", async () => {
    const ring = (globalThis as { __decisionRing?: object[] }).__decisionRing!;
    ring.push({ item: "deal", action: "approve", by: "Fiona", note: "", at: "2026-12-01T09:00:00.000Z", persisted: true, via: "n8n", id: 1 });
    const p = await sent({ item: "case:hughes-cis-check", action: "approve" });
    const want = signedOn(caseById("hughes-cis-check")!);
    expect(p.signed_on).toEqual(want);
    const { decisions } = await (await GET(new Request("http://localhost/api/decisions"))).json();
    expect(decisions[0].signed_on).toEqual(want);
    const old = decisions.find((d: { at: string }) => d.at === "2026-12-01T09:00:00.000Z");
    expect(old).toMatchObject({ item: "deal", action: "approve" });
    expect(old).not.toHaveProperty("signed_on");
  });

  it("stores no snapshot when the case is unknown", async () => {
    expect(await sent({ item: "question:nope", action: "hold" })).not.toHaveProperty("signed_on");
  });

  it("snapshots the case the item names, not a conflicting case_id", async () => {
    const p = await sent({ item: "case:hughes-cis-check", action: "approve", case_id: "carter-tax-check" });
    expect(p.signed_on).toEqual(signedOn(caseById("hughes-cis-check")!));
    expect(await sent({ item: "alert:nope", action: "hold", case_id: "hughes-cis-check" })).not.toHaveProperty("signed_on");
  });

  it("a payment hold on an alert records the held amount", async () => {
    const deal = caseById("larkhall-deal-check")!;
    const alert = deal.alerts.find((a) => a.amount)!;
    const p = await sent({ item: `alert:${alert.id}`, action: "hold", case_id: deal.id });
    expect(p.signed_on.figures).toContainEqual({ id: alert.amount!.id, pence: alert.amount!.pence });
  });
});

it("stores the kind, refuses an unknown one, and reads an old entry without a kind as an answer (#456)", async () => {
  const p = await sent({ item: "alert:nope", action: "approve", kind: "catch.resolved" });
  expect(p.kind).toBe("catch.resolved");
  expect((await POST(req({ item: "deal", action: "approve", kind: "send" }))).status).toBe(400);
  const ring = (globalThis as { __decisionRing?: object[] }).__decisionRing!;
  ring.push({ item: "deal", action: "approve", by: "Fiona", note: "", at: "2026-11-30T09:00:00.000Z", persisted: true, via: "n8n", id: 2 });
  const { decisions } = await (await GET(new Request("http://localhost/api/decisions"))).json();
  const old = decisions.find((d: { at: string }) => d.at === "2026-11-30T09:00:00.000Z");
  expect(kindOf(old)).toBe("answer");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("accepts a reviewer's reject of an intake match", async () => {
  const p = await sent({ item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43", action: "reject" });
  expect(p).toMatchObject({ action: "reject", item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43" });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
