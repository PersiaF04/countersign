// Twilio helpers for the WhatsApp routes: signature check and the team-only allow list.
import { createHmac, timingSafeEqual } from "node:crypto";

const norm = (n: string) => n.replace(/^whatsapp:/i, "").replace(/[\s()-]/g, "");

/** WHATSAPP_ALLOWED is a comma-separated list of team-controlled numbers; empty means nobody. */
export function isAllowed(number: string): boolean {
  const allowed = (process.env.WHATSAPP_ALLOWED ?? "").split(",").map(norm).filter(Boolean);
  return allowed.includes(norm(number));
}

/** X-Twilio-Signature = base64(HMAC-SHA1(token, url + sorted key+value pairs)). */
export function validSignature(token: string, url: string, params: Record<string, string>, signature: string): boolean {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = Buffer.from(createHmac("sha1", token).update(data, "utf8").digest("base64"));
  const got = Buffer.from(signature);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** The public URL Twilio signed: TWILIO_WEBHOOK_URL if set, else rebuilt from forwarded headers. */
export function publicUrl(req: Request): string {
  if (process.env.TWILIO_WEBHOOK_URL) return process.env.TWILIO_WEBHOOK_URL;
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}${u.pathname}${u.search}`;
}

export const basicAuth = (sid: string, token: string) => "Basic " + Buffer.from(`${sid}:${token}`).toString("base64");
