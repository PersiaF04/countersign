// Sessions (#340): a random token in an HttpOnly, Secure, SameSite=Lax cookie; the store keeps only its SHA-256.
import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { AuthError, relyingParty } from "./passkeys";
import { newToken, sha256, type AuthStore } from "./store";
import { SESSION_COOKIE, SESSION_TTL_MS, authEnabled, type AuditRow, type Session, type SignedIn, type User } from "./types";

export const signedIn = (u: User): SignedIn => ({ authEnabled: true, user: { id: u.id, name: u.name, role: u.role }, firmId: u.firmId });

const cookie = (value: string, maxAgeS: number) => `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeS}`;

export function audit(store: AuthStore, row: Omit<AuditRow, "id" | "at">, now = new Date()) {
  store.appendAudit({ id: randomUUID(), at: now.toISOString(), ...row });
}

/** Starts a session, records the sign-in and answers with the session, setting the cookie. */
export function signIn(store: AuthStore, user: User, now = new Date()) {
  const token = newToken();
  store.putSession({ tokenHash: sha256(token), userId: user.id, firmId: user.firmId, expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString() });
  audit(store, { firmId: user.firmId, userId: user.id, action: "sign_in", target: user.id }, now);
  const res = NextResponse.json(signedIn(user));
  res.headers.append("set-cookie", cookie(token, SESSION_TTL_MS / 1000));
  return res;
}

function token(req: Request) {
  const pair = (req.headers.get("cookie") ?? "").split(";").map((p) => p.trim()).find((p) => p.startsWith(`${SESSION_COOKIE}=`));
  return pair?.slice(SESSION_COOKIE.length + 1) || undefined;
}

/** The signed-in user and session; firmId always comes from here, never from the request. */
export function current(store: AuthStore, req: Request, now = new Date()): { user: User; session: Session } | undefined {
  const t = token(req);
  const session = t ? store.getSession(sha256(t), now) : undefined;
  const user = session && store.getUser(session.userId);
  return user && session ? { user, session } : undefined;
}

export function signOut(store: AuthStore, req: Request) {
  const t = token(req);
  if (t) store.deleteSession(sha256(t));
  const res = NextResponse.json({ ok: true });
  res.headers.append("set-cookie", cookie("", 0));
  return res;
}

/** An /api/auth handler: 404 while auth is off; 403 for another site's Origin (no login CSRF); AuthError → `{ error }`. */
export async function authRoute(req: Request, run: () => Promise<Response>) {
  if (!authEnabled()) return NextResponse.json({ error: "sign-in is off on this deploy (COUNTERSIGN_AUTH)" }, { status: 404 });
  const origin = req.headers.get("origin");
  if (origin && origin !== relyingParty(req).origin) return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  try {
    return await run();
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function fields<K extends string>(req: Request, ...keys: K[]): Promise<Record<K, string> & Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  for (const k of keys) if (typeof b?.[k] !== "string" || !b[k].trim()) throw new AuthError(400, `${k} required`);
  return b ?? {};
}
