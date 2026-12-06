// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { firm } from "../../../../lib/firm";
import { INBOX, MAX_BYTES, type IntakeResponse } from "../../../../lib/intake";
import { POST } from "./route";

const TOKEN = "t0ken-for-the-sample-firm-0123456789";
const EML = "From: Bills <bills@unknown-supplier.test>\r\nTo: in@firm.test\r\nSubject: Invoice 42\r\nMessage-ID: <42@unknown-supplier.test>\r\n\r\nPlease find invoice 42.\r\n";
let store: string;

const post = (body: BodyInit, type = "message/rfc822", token = TOKEN) =>
  POST(new Request(`https://cs.test/api/inbound-email/${token}`, { method: "POST", body, headers: { "content-type": type } }),
    { params: Promise.resolve({ token }) });

beforeEach(() => {
  store = fs.mkdtempSync(path.join(os.tmpdir(), "inbound-test-"));
  vi.stubEnv("COUNTERSIGN_EVIDENCE_DIR", store);
  vi.stubEnv("COUNTERSIGN_INBOUND_EMAIL_TOKEN", TOKEN);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(store, { recursive: true, force: true });
});

describe("POST /api/inbound-email/<token> (the real engine on a temp file store)", () => {
  it("answers 404 for a wrong token, or when no token is configured", async () => {
    expect((await post(EML, "message/rfc822", "wrong-token-wrong-token")).status).toBe(404);
    vi.stubEnv("COUNTERSIGN_INBOUND_EMAIL_TOKEN", "");
    expect((await post(EML)).status).toBe(404);
  });

  it("refuses a message over 10 MB with 413", async () => {
    const big = new Uint8Array(MAX_BYTES + 1).fill(0x61);
    big.set(new TextEncoder().encode("Subject: big\r\n\r\n"));
    expect((await post(big)).status).toBe(413);
  });

  it("refuses a body that isn't an email", async () => {
    expect((await post(new Uint8Array([0x4d, 0x5a, 0, 0]))).status).toBe(400);
  });

  it("stores the message as an email in the firm's store; an unknown sender waits in the reviewer's inbox", async () => {
    const res = await post(EML);
    expect(res.status).toBe(200);
    const out = (await res.json()) as IntakeResponse;
    expect(out.proposal).toMatchObject({ client: INBOX, kind: "message" });
    expect(out.stored.path.startsWith(`${firm.id}/${INBOX}/`)).toBe(true);
    expect((await (await post(EML)).json()).duplicate).toBe(true);
  });

  it("routes a Bcc'd message by the envelope recipient when no header has the plus-address (#567)", async () => {
    const res = await POST(new Request(`https://cs.test/api/inbound-email/${TOKEN}?to=${encodeURIComponent(`${firm.id}+carter@in.test`)}`,
      { method: "POST", body: EML, headers: { "content-type": "message/rfc822" } }), { params: Promise.resolve({ token: TOKEN }) });
    const out = (await res.json()) as IntakeResponse;
    expect(out.proposal?.client).toBe("carter");
    expect(out.stored.path.startsWith(`${firm.id}/carter/`)).toBe(true);
    const odd = await POST(new Request(`https://cs.test/api/inbound-email/${TOKEN}`, { method: "POST", body: EML.replace("42", "43"),
      headers: { "content-type": "message/rfc822", "x-original-to": `${firm.id}+../../etc@in.test` } }), { params: Promise.resolve({ token: TOKEN }) });
    expect(((await odd.json()) as IntakeResponse).proposal?.client).toBe(INBOX);
  });
});

