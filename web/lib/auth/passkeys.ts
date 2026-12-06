// WebAuthn ceremonies (#340) with @simplewebauthn/server. Every challenge is stored server-side and taken
// (deleted) before the response is checked, so a replayed response finds no challenge and is refused.
import { randomUUID } from "node:crypto";

import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";

import { sha256, type AuthStore } from "./store";
import { CHALLENGE_TTL_MS, type Challenge, type User } from "./types";

export class AuthError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/**
 * Origin and RP ID: COUNTERSIGN_ORIGIN / COUNTERSIGN_RP_ID, else the address the browser used (proxy headers, then
 * Host). Not req.url: Next rewrites 127.0.0.1 to localhost there, which would never match the browser's Origin.
 */
export function relyingParty(req: Request) {
  const url = new URL(req.url);
  const h = (name: string) => req.headers.get(name)?.split(",")[0].trim() || undefined;
  const seen = `${h("x-forwarded-proto") ?? url.protocol.slice(0, -1)}://${h("x-forwarded-host") ?? h("host") ?? url.host}`;
  const origin = (process.env.COUNTERSIGN_ORIGIN ?? seen).replace(/\/+$/, "");
  return { origin, rpID: process.env.COUNTERSIGN_RP_ID ?? new URL(origin).hostname };
}

const expires = (now: Date) => new Date(now.getTime() + CHALLENGE_TTL_MS).toISOString();
const GONE = "this invite link was used or has expired: ask the firm owner for a new one";

/** Takes the challenge the browser signed; it can't be used again, whatever happens next. */
function take(store: AuthStore, response: unknown, kind: Challenge["kind"], now: Date): Challenge {
  let signed: unknown;
  try {
    const data = (response as { response: { clientDataJSON: string } }).response.clientDataJSON;
    signed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")).challenge;
  } catch {
    throw new AuthError(400, "response is not a WebAuthn response");
  }
  const c = typeof signed === "string" ? store.takeChallenge(signed, now) : undefined;
  if (!c || c.kind !== kind) throw new AuthError(400, "challenge unknown, used or expired: start again");
  return c;
}

export async function registrationOptions(store: AuthStore, req: Request, token: string, name: string, now = new Date()) {
  const inviteHash = sha256(token);
  if (!store.findInvite(inviteHash, now)) throw new AuthError(410, GONE);
  const userId = randomUUID();
  const options = await generateRegistrationOptions({
    rpName: "Countersign", rpID: relyingParty(req).rpID, userName: name, userID: new TextEncoder().encode(userId),
    attestationType: "none", authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  store.putChallenge({ challenge: options.challenge, kind: "register", inviteHash, userId, name, expiresAt: expires(now) });
  return options;
}

export async function verifyRegistration(store: AuthStore, req: Request, token: string, response: unknown, now = new Date()): Promise<User> {
  const c = take(store, response, "register", now);
  if (c.inviteHash !== sha256(token) || !c.userId || !c.name) throw new AuthError(400, "challenge does not belong to this invite");
  const { origin, rpID } = relyingParty(req);
  const out = await verifyRegistrationResponse({ response: response as RegistrationResponseJSON, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID }).catch(() => undefined);
  if (!out?.verified || !out.registrationInfo) throw new AuthError(400, "passkey could not be verified");
  const invite = store.useInvite(c.inviteHash, now);
  if (!invite) throw new AuthError(410, GONE);
  const user: User = { id: c.userId, firmId: invite.firmId, name: c.name, role: invite.role, createdAt: now.toISOString() };
  const cred = out.registrationInfo.credential;
  store.putUser(user);
  store.putCredential({ id: cred.id, userId: user.id, publicKey: isoBase64URL.fromBuffer(cred.publicKey), counter: cred.counter, transports: cred.transports });
  return user;
}

export async function authenticationOptions(store: AuthStore, req: Request, now = new Date()) {
  const options = await generateAuthenticationOptions({ rpID: relyingParty(req).rpID, userVerification: "required" });
  store.putChallenge({ challenge: options.challenge, kind: "login", expiresAt: expires(now) });
  return options;
}

export async function verifyAuthentication(store: AuthStore, req: Request, response: unknown, now = new Date()): Promise<User> {
  const c = take(store, response, "login", now);
  const cred = store.getCredential(String((response as { id?: unknown }).id));
  const user = cred && store.getUser(cred.userId);
  if (!cred || !user) throw new AuthError(401, "unknown passkey");
  const { origin, rpID } = relyingParty(req);
  const out = await verifyAuthenticationResponse({
    response: response as AuthenticationResponseJSON, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: cred.id, publicKey: isoBase64URL.toBuffer(cred.publicKey), counter: cred.counter, transports: cred.transports as never },
  }).catch(() => undefined);
  if (!out?.verified) throw new AuthError(401, "passkey could not be verified");
  store.setCounter(cred.id, out.authenticationInfo.newCounter);
  return user;
}
