import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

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
});

it("accepts a reviewer's reject of an intake match", async () => {
  const p = await sent({ item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43", action: "reject" });
  expect(p).toMatchObject({ action: "reject", item: "receipt:m-028b6aba81d55c67.f-885253df03d4cb43" });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
