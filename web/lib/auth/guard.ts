// Route guard (#340): every /api route outside /api/auth calls guard() first. Auth off → the route runs as before.
// Auth on → a session (or the n8n service token) is required, the role is checked, and firmId comes from the
// session, never from the request. A route returns the Response guard() gives back.
import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { loadedFirm } from "../engineOutput";
import { bearerLink, verifyClientLink } from "./clientLink";
import { audit, current } from "./session";
import { authStore } from "./store";
import { authEnabled, can, type AuditAction, type Permission, type User } from "./types";

export type Caller = { open: true } | { open: false; user: User; firmId: string };

/** n8n reads cases and posts files with `Authorization: Bearer $COUNTERSIGN_SERVICE_TOKEN`, as a preparer of one firm. */
function service(req: Request): Caller | undefined {
  const token = process.env.COUNTERSIGN_SERVICE_TOKEN, firmId = process.env.COUNTERSIGN_SERVICE_FIRM;
  const sent = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (!token || !firmId || sent.length !== Buffer.byteLength(token) || !timingSafeEqual(sent, Buffer.from(token))) return undefined;
  return { open: false, firmId, user: { id: "service", firmId, name: "n8n", role: "preparer", createdAt: "" } };
}

/** `firmData`: the route reads the loaded firm's data (`COUNTERSIGN_FIRM`, else the sample), so another firm's caller gets 404 (#508). */
export function guard(req: Request, need?: Permission, firmData = false): Caller | Response {
  if (!authEnabled()) return { open: true };
  const me = current(authStore(), req);
  const who: Caller | undefined = me ? { open: false, user: me.user, firmId: me.session.firmId } : service(req);
  const link = who ? undefined : bearerLink(req);
  if (link && !("error" in verifyClientLink(link))) {  // a client's link (#400) only answers
    return NextResponse.json({ error: "a client link can only send the client's reply" }, { status: 403 });
  }
  if (!who || who.open) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  if (need && !can(who.user.role, need)) return NextResponse.json({ error: `a ${who.user.role} can't ${need}` }, { status: 403 });
  if (firmData && who.firmId !== loadedFirm(false).firmId) return NextResponse.json({ error: "not found" }, { status: 404 });
  return who;
}

/** Whether the caller may see records of `firmId`. */
export const sees = (who: Caller, firmId: string) => who.open || who.firmId === firmId;

/** Appends an audit row for a signed-in caller; nothing while auth is off. */
export function recordAudit(who: Caller, action: AuditAction, target: string, detail?: string) {
  if (!who.open) audit(authStore(), { firmId: who.firmId, userId: who.user.id, action, target, ...(detail && { detail }) });
}
