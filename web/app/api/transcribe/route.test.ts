import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const req = (body: BodyInit, type = "audio/ogg") =>
  new Request("http://localhost/api/transcribe", { method: "POST", headers: { "content-type": type }, body });

describe("POST /api/transcribe", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns {text} from ElevenLabs scribe_v1 for an audio body", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ text: "can I take the deal" })));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(req(new Uint8Array([1, 2, 3])));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "can I take the deal" });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("speech-to-text");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    const form = init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v1");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("labels a missing key honestly instead of returning an empty transcript", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    const res = await POST(req(new Uint8Array([1])));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain("no ElevenLabs key");
  });

  it("rejects a non-audio body", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "test-key");
    const res = await POST(req(JSON.stringify({ text: "hi" }), "application/json"));
    expect(res.status).toBe(415);
  });

  it("caps the body at 10 MB", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "test-key");
    const res = await POST(req(new Uint8Array(10 * 1024 * 1024 + 1)));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toContain("10 MB");
  });
});
