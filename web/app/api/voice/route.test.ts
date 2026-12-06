// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const ask = (body: object) => new Request("http://localhost/api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("POST /api/voice with a case_id (pocket FD)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("answers from the case's figures with its rule, as text with no key", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    const body = await (await POST(ask({ text: "did you see the email?? can I take it??", case_id: "larkhall-deal-check" }))).json();
    expect(body).toMatchObject({ voice: false, built_by: "engine", countersigned: false, rule: { name: "NCSC: business email compromise / payment diversion" } });
    expect(body.answer).toContain("-£9,104.81");
    expect(body.figures.map((f: { id: string }) => f.id)).toEqual(["cash.low.with_deal", "cash.low.with_deal_30", "cash.extra_needed", "alert.bci5549"]);
    expect(body.figures[0].source.file).toBeTruthy();
  });

  it("rejects an unknown case and keeps what-ifs on the scenario table", async () => {
    expect((await POST(ask({ text: "hi", case_id: "nope" }))).status).toBe(404);
    expect((await (await POST(ask({ text: "what if they pay in 30 days?" }))).json()).scenario.payment_days).toBe(30);
  });
});
