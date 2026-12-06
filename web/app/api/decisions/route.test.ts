import { afterEach, describe, expect, it, vi } from "vitest";
import { caseById } from "../../../lib/cases";
import { signedOn } from "../../../lib/signedOn";
import { GET, POST } from "./route";

const req = (body: object) =>
  new Request("http://localhost/api/decisions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function sent(body: object) {
  vi.stubEnv("N8N_DECISION_WEBHOOK", "https://n8n.test/webhook/decision");
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 7 })));
  vi.stubGlobal("fetch", fetchMock);
  const res = await POST(req(body));
  expect(res.status).toBe(200);
  expect(fetchMock).toHaveBeenCalledOnce();
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return JSON.parse(String(init.body));
}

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
    const { decisions } = await (await GET()).json();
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

it("accepts a reviewer's reject of an intake match", async () => {
  const p = await sent({ item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43", action: "reject" });
  expect(p).toMatchObject({ action: "reject", item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43" });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
