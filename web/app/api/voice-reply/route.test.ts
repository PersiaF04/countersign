// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { REVIEWER } from "../../../lib/firm";

const req = (body: object, secret = "s") =>
  new Request("http://localhost/api/voice-reply", { method: "POST", headers: { "content-type": "application/json", "x-voice-reply-secret": secret }, body: JSON.stringify(body) });
const signed = { case_id: "carter-tax-check", text: "Put aside about £13,500.", action: "approve", by: REVIEWER };

describe("POST /api/voice-reply", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("appends the case's own rule and falls back to text with no key", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    const body = await (await POST(req(signed))).json();
    expect(body.spoken).toBe(false);
    expect(body.fallback_reason).toMatch(/no ElevenLabs key/);
    expect(body.text).toBe("Put aside about £13,500.\n\nThe rule that changed it: GOV.UK: Deposit protection schemes and landlords.");
  });

  it("adds no rule line when the case has no rule", async () => {
    const body = await (await POST(req({ ...signed, case_id: "larkhall-receipts-chase" }))).json();
    expect(body.rule).toBeNull();
    expect(body.text).toBe(signed.text);
  });

  it("speaks the reply when ElevenLabs answers", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k");
    vi.stubEnv("ELEVENLABS_VOICE_ID", "v");
    vi.stubEnv("VOICE_REPLY_SECRET", "s");
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2])));
    vi.stubGlobal("fetch", fetchMock);
    const body = await (await POST(req(signed))).json();
    expect(body).toMatchObject({ spoken: true, mime: "audio/mpeg", audio: "AQI=" });
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).text).toBe(body.text);
  });

  it("never speaks without the shared secret", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k");
    vi.stubEnv("VOICE_REPLY_SECRET", "");
    expect((await (await POST(req(signed))).json()).fallback_reason).toMatch(/VOICE_REPLY_SECRET not set/);
    vi.stubEnv("VOICE_REPLY_SECRET", "s");
    expect((await POST(req(signed, "forged"))).status).toBe(401);
  });

  it("refuses an unsigned reply and an unknown case", async () => {
    expect((await POST(req({ ...signed, action: "hold" }))).status).toBe(409);
    expect((await POST(req({ ...signed, by: "someone" }))).status).toBe(409);
    expect((await POST(req({ ...signed, case_id: "nope" }))).status).toBe(404);
  });
});
