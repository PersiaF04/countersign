// @vitest-environment node
import { describe, expect, it } from "vitest";

import { envelopeRecipients, extractMessage, looksLikeEmail, readCapped, tokenMatches } from "./inboundEmail";

const TOKEN = "t0ken-for-the-sample-firm-0123456789";
const EML = "From: Bills <bills@unknown-supplier.test>\r\nTo: in@firm.test\r\nSubject: Invoice 42\r\n\r\nPlease find invoice 42.\r\n";

describe("inbound email helpers", () => {
  it("matches only the configured token, and never a short or unset one", () => {
    expect(tokenMatches(TOKEN, TOKEN)).toBe(true);
    expect(tokenMatches(TOKEN.slice(0, -1), TOKEN)).toBe(false);
    expect(tokenMatches("", undefined)).toBe(false);
    expect(tokenMatches("short", "short")).toBe(false);
  });

  it("stops reading a body once it passes the cap", async () => {
    const big = new Request("https://cs.test/", { method: "POST", body: new Uint8Array(101) });
    expect(await readCapped(big, 100)).toBeUndefined();
    expect((await readCapped(new Request("https://cs.test/", { method: "POST", body: "abc" }), 100))?.byteLength).toBe(3);
  });

  it("reads the message from rfc822 or the multipart 'email' field, and refuses anything else", async () => {
    const bytes = new TextEncoder().encode(EML);
    expect(await extractMessage(bytes, "message/rfc822")).toEqual({ message: bytes });
    const form = new FormData();
    form.set("email", EML);
    const req = new Request("https://cs.test/", { method: "POST", body: form });
    const got = await extractMessage(new Uint8Array(await req.arrayBuffer()), req.headers.get("content-type")!);
    expect("message" in got && new TextDecoder().decode(got.message)).toBe(EML);
    const latin1 = new Uint8Array([...new TextEncoder().encode("Subject: caf"), 0xe9, 0x0d, 0x0a]); // 8-bit, not UTF-8
    const raw = new Uint8Array([...new TextEncoder().encode('--b1\r\nContent-Disposition: form-data; name="EMAIL"\r\n\r\nx@y.test\r\n--b1\r\n' +
      'Content-Disposition: form-data; name="email"\r\n\r\n'), ...latin1, ...new TextEncoder().encode("\r\n--b1--\r\n")]);
    expect(await extractMessage(raw, "multipart/form-data; boundary=b1")).toEqual({ message: latin1 });
    expect(await extractMessage(bytes, "application/json")).toMatchObject({ status: 415 });
    expect(await extractMessage(bytes, "multipart/form-data; boundary=x")).toMatchObject({ status: 400 });
    expect(looksLikeEmail(new TextEncoder().encode("just text"))).toBe(false);
    expect(looksLikeEmail(new TextEncoder().encode("From a@b.test Mon Dec  6 10:00:00 2026\nFrom: a@b.test\n"))).toBe(true);
  });

  it("reads envelope recipients from ?to= and the multipart recipient field, dropping anything not a plain address (#567)", () => {
    const type = "multipart/form-data; boundary=b";
    const body = new TextEncoder().encode("--b\r\nContent-Disposition: form-data; name=\"recipient\"\r\n\r\nSample+Carter@in.firm.test\r\n--b--\r\n");
    expect(envelopeRecipients("https://cs.test/x?to=sample%2Blarkhall%40in.firm.test,%3Cbad%3E,-x", body, type))
      .toEqual(["sample+larkhall@in.firm.test", "sample+carter@in.firm.test"]);
    expect(envelopeRecipients("https://cs.test/x", new Uint8Array(), "message/rfc822")).toEqual([]);
  });
});
