// Inbound email webhook helpers (#227): any provider that forwards the raw RFC 822 message (Cloudflare Email
// Workers, Postmark, Mailgun, SendGrid inbound parse) posts it to /api/inbound-email/<token>. docs/api.md.
import { createHash, timingSafeEqual } from "node:crypto";

import { MAX_BYTES } from "./intake";

/** Room for multipart boundaries and headers around a 10 MB message. */
export const BODY_LIMIT = MAX_BYTES + 64 * 1024;
/** A shorter configured token is treated as unset, so a weak secret never opens the door. */
export const MIN_TOKEN = 16;

/** Constant time: both sides are hashed first, so neither the length nor a prefix of the token leaks. */
export function tokenMatches(sent: string, expected: string | undefined): boolean {
  if (!expected || expected.length < MIN_TOKEN) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(sent), h(expected));
}

/** The body, read at most `limit` bytes; undefined once it goes over, so a chunked body is never buffered unbounded. */
export async function readCapped(req: Request, limit = BODY_LIMIT): Promise<Uint8Array | undefined> {
  if (Number(req.headers.get("content-length") ?? 0) > limit) return undefined;
  if (!req.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.byteLength;
    if (size > limit) { await reader.cancel().catch(() => {}); return undefined; }
    chunks.push(r.value);
  }
  const out = new Uint8Array(size);
  chunks.reduce((at, c) => (out.set(c, at), at + c.byteLength), 0);
  return out;
}

/** Text with a header block: an optional mbox `From ` line, then `Name: value`. */
export function looksLikeEmail(raw: Uint8Array): boolean {
  const head = new TextDecoder().decode(raw.subarray(0, 1024));
  return raw.length > 0 && !head.includes("\0") && /^(From [^\r\n]*\r?\n)?[!-9;-~]+:/.test(head);
}

export type Extracted = { message: Uint8Array } | { error: string; status: number };

/** The bytes of the multipart part named `name`, untouched: formData() would decode a text field as UTF-8 and
 *  replace an 8-bit message's other-charset bytes, so the evidence would not be the email that arrived. */
export function multipartPart(body: Uint8Array, contentType: string, name: string): Uint8Array | undefined {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType), boundary = m?.[1] ?? m?.[2];
  if (!boundary) return undefined;
  const buf = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const open = Buffer.from(`--${boundary}`), next = Buffer.from(`\r\n--${boundary}`);
  // The header name is case-insensitive, the field name is not: an "EMAIL" address field is not the "email" part.
  const field = new RegExp(`;\\s*name="?${name}"?(;|\\s*$)`);
  const named = (head: string) => head.split("\r\n").some((l) => /^content-disposition:/i.test(l) && field.test(l));
  for (let at = buf.indexOf(open); at !== -1;) {
    const start = at + open.length, end = buf.indexOf(next, start);
    if (end === -1) return undefined;
    const part = buf.subarray(start, end), split = part.indexOf("\r\n\r\n");
    if (split !== -1 && named(part.subarray(0, split).toString("latin1"))) return new Uint8Array(part.subarray(split + 4));
    at = end + 2;
  }
  return undefined;
}

/** The raw message from a `message/rfc822` body or the `email` field of a `multipart/form-data` one. */
export async function extractMessage(body: Uint8Array, contentType: string): Promise<Extracted> {
  const type = contentType.split(";")[0].trim().toLowerCase();
  let message: Uint8Array;
  if (type === "message/rfc822") message = body;
  else if (type === "multipart/form-data") {
    const field = multipartPart(body, contentType, "email");
    if (!field) return { error: "multipart field 'email' required", status: 400 };
    message = field;
  } else return { error: "send message/rfc822, or multipart/form-data with an 'email' field", status: 415 };
  if (message.byteLength > MAX_BYTES) return { error: "message over 10 MB", status: 413 };
  if (!looksLikeEmail(message)) return { error: "not an RFC 822 message", status: 400 };
  return { message };
}

const ADDRESS = /^[^\s@<>"(),;:\[\]]{1,64}@[a-z0-9.-]{1,253}$/i;
/** SMTP envelope recipients the provider passed beside the message (#567): a Bcc'd plus-address is only there. From
 *  `?to=` (comma-separated, e.g. a Cloudflare Worker's `message.to`) or the multipart `recipient` field (Mailgun).
 *  Routing metadata only, never stored in the message; at most 10 plain addresses, anything else is dropped, and the
 *  engine acts only on `<firm>+<client>@` for a known client. */
export function envelopeRecipients(url: string, body: Uint8Array, contentType: string): string[] {
  const multipart = contentType.split(";")[0].trim().toLowerCase() === "multipart/form-data";
  const field = multipart ? multipartPart(body, contentType, "recipient") : undefined;
  const raw = `${new URL(url).searchParams.get("to") ?? ""},${field ? new TextDecoder().decode(field) : ""}`;
  return [...new Set(raw.split(",").map((a) => a.trim().toLowerCase()).filter((a) => ADDRESS.test(a)))].slice(0, 10);
}
