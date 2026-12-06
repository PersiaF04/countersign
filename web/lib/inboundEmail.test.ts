// @vitest-environment node
import { describe, expect, it } from "vitest";

import { MAX_ENVELOPE, envelopeRecipients, extractMessage, looksLikeEmail, readCapped, tokenMatches } from "./inboundEmail";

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

  it("reads the firm's plus-addresses from provider headers, the query or form fields (#567)", async () => {
    const env = (r: Request, b = new Uint8Array()) => envelopeRecipients(r, b, r.headers.get("content-type") ?? "", "Sample").sort();
    const hdr = new Request("https://cs.test/?to=Sample%2BCarter%40in.test", { method: "POST",
      headers: { "x-original-to": "<sample+larkhall@in.test>", "x-envelope-to": "a@b.test; sample+carter@in.test" } });
    expect(env(hdr)).toEqual(["sample+carter@in.test", "sample+larkhall@in.test"]);
    const form = new FormData();
    form.set("email", EML);
    form.set("to", Array.from({ length: 30 }, (_, i) => `person${i}@b.test`).join(", ")); // never crowds out an alias
    form.set("envelope", JSON.stringify({ to: ["sample+hughes@in.test"], from: "sample+jordan-lee@relay.test" }));
    form.set("envelope[to]", "sample+carter@in.test");
    form.set("recipient", "Clerk <sample+larkhall@in.test>, not an address");
    form.append("recipient", "sample+zed@in.test"); // a repeated field keeps every value, so ambiguity survives
    const req = new Request("https://cs.test/?to=a%40q.test&to=sample%2Bq%40q.test", { method: "POST", body: form });
    expect(env(req, new Uint8Array(await req.arrayBuffer()))).toEqual(["sample+carter@in.test", "sample+hughes@in.test",
      "sample+larkhall@in.test", "sample+q@q.test", "sample+zed@in.test"]); // never SendGrid's sender
    const bad = new FormData();
    bad.set("envelope", "{not json");
    const badReq = new Request("https://cs.test/", { method: "POST", body: bad });
    expect(env(badReq, new Uint8Array(await badReq.arrayBuffer()))).toEqual([]);
    const list = (n: number) => new Request("https://cs.test/", { headers: { "x-envelope-to": Array.from({ length: n }, (_, i) => `sample+c${i}@b.test`).join(",") } });
    expect(env(list(MAX_ENVELOPE))).toHaveLength(MAX_ENVELOPE);
    expect(env(list(MAX_ENVELOPE + 1))).toEqual([]); // too many: none, rather than a list cut short
  });
});
