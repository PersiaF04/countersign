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
  return multipartParts(body, contentType, name)[0];
}

/** Every multipart part named `name`, in order (a provider may repeat a field). */
export function multipartParts(body: Uint8Array, contentType: string, name: string): Uint8Array[] {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType), boundary = m?.[1] ?? m?.[2], out: Uint8Array[] = [];
  if (!boundary) return out;
  const buf = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const open = Buffer.from(`--${boundary}`), next = Buffer.from(`\r\n--${boundary}`);
  // The header name is case-insensitive, the field name is not: an "EMAIL" address field is not the "email" part.
  const field = new RegExp(`;\\s*name="?${name.replace(/[[\]\\^$.*+?(){}|]/g, "\\$&")}"?(;|\\s*$)`);
  const named = (head: string) => head.split("\r\n").some((l) => /^content-disposition:/i.test(l) && field.test(l));
  for (let at = buf.indexOf(open); at !== -1;) {
    const start = at + open.length, end = buf.indexOf(next, start);
    if (end === -1) return out;
    const part = buf.subarray(start, end), split = part.indexOf("\r\n\r\n");
    if (split !== -1 && named(part.subarray(0, split).toString("latin1"))) out.push(new Uint8Array(part.subarray(split + 4)));
    at = end + 2;
  }
  return out;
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

/** At most this many of the firm's plus-addresses are passed on; past it none are, so a list is never cut short. */
export const MAX_ENVELOPE = 20;
const ADDRESS = /[a-z0-9._%+=-]{1,64}@[a-z0-9.-]{1,190}/gi;
const ENVELOPE_HEADERS = ["x-envelope-to", "x-original-to"];
const ENVELOPE_FIELDS = ["envelope[to]", "recipient", "to"];

/** SendGrid's `envelope` JSON names the sender too: only its `to` is a recipient; malformed JSON gives none. */
function sendgridTo(text: string): string[] {
  try {
    const to = (JSON.parse(text) as { to?: unknown } | null)?.to;
    return (Array.isArray(to) ? to : [to]).filter((a): a is string => typeof a === "string");
  } catch { return []; }
}

/** The SMTP envelope recipients the provider reported (#567): request headers X-Envelope-To or X-Original-To, the
 *  `to` query parameter, or a multipart field (`envelope[to]`, SendGrid's `envelope` JSON, Mailgun's `recipient`,
 *  `to`). Only the firm's own `<firmId>+…@` addresses come out, since nothing else can route; more than
 *  MAX_ENVELOPE gives none. The engine reads them only when no message header has a plus-address. */
export function envelopeRecipients(req: Request, body: Uint8Array, contentType: string, firmId: string): string[] {
  const found = [...ENVELOPE_HEADERS.map((h) => req.headers.get(h)), ...new URL(req.url).searchParams.getAll("to")];
  if (/^multipart\/form-data/i.test(contentType.trim())) {
    const text = (name: string) => multipartParts(body, contentType, name).map((p) => new TextDecoder().decode(p));
    for (const name of ENVELOPE_FIELDS) found.push(...text(name));
    found.push(...text("envelope").flatMap(sendgridTo));
  }
  const tag = `${firmId.toLowerCase()}+`;
  const all = new Set(found.flatMap((v) => (v ?? "").match(ADDRESS) ?? []).map((a) => a.toLowerCase())
    .filter((a) => a.startsWith(tag)));
  return all.size > MAX_ENVELOPE ? [] : [...all];
}
