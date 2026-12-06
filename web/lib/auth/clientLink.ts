// Signed client links (#400): a client has no account, so the link the firm sends carries an HMAC capability
// for one reply to one case. Token = base64url(JSON payload) "." base64url(HMAC-SHA256(secret, payload part)).
// The secret is COUNTERSIGN_CLIENT_LINK_SECRET (32+ characters); without it no link signs or verifies.
import { createHmac, timingSafeEqual } from "node:crypto";

export const CLIENT_LINK_MAX_MS = 7 * 24 * 60 * 60 * 1000;
export const CLIENT_REPLY = "client-reply";

export interface ClientLink { firm: string; client: string; case: string; exp: number; purpose: typeof CLIENT_REPLY }

const secret = () => {
  const s = process.env.COUNTERSIGN_CLIENT_LINK_SECRET;
  return s && s.length >= 32 ? s : undefined;
};
const mac = (key: string, part: string) => createHmac("sha256", key).update(part).digest("base64url");

/** A token for one client's reply to one case; `ttlMs` is capped at 7 days. */
export function signClientLink(to: { firm: string; client: string; case: string }, ttlMs = CLIENT_LINK_MAX_MS, now = Date.now()) {
  const key = secret();
  if (!key) throw new Error("COUNTERSIGN_CLIENT_LINK_SECRET (32+ characters) is not set");
  const body: ClientLink = { ...to, exp: now + Math.min(ttlMs, CLIENT_LINK_MAX_MS), purpose: CLIENT_REPLY };
  const part = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${part}.${mac(key, part)}`;
}

/** The link's claims, or why it is refused (bad signature, expired, wrong purpose, longer than 7 days). */
export function verifyClientLink(token: string, now = Date.now()): ClientLink | { error: string } {
  const key = secret();
  if (!key) return { error: "client links are not set up on this server" };
  const [part, sig, extra] = token.split(".");
  if (!part || !sig || extra !== undefined) return { error: "malformed link" };
  const want = Buffer.from(mac(key, part)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { error: "link signature does not match" };
  let c: Partial<ClientLink>;
  try {
    c = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return { error: "malformed link" };
  }
  if (c.purpose !== CLIENT_REPLY || typeof c.exp !== "number" || ![c.firm, c.client, c.case].every((v) => typeof v === "string" && v)) {
    return { error: "not a client reply link" };
  }
  if (c.exp <= now) return { error: "link has expired" };
  if (c.exp - now > CLIENT_LINK_MAX_MS) return { error: "link lasts longer than 7 days" };
  return c as ClientLink;
}

/** The client link token sent as `Authorization: Bearer <token>`, if the header holds one (two dot-separated parts). */
export const bearerLink = (req: Request) => /^Bearer +([\w-]+\.[\w-]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
