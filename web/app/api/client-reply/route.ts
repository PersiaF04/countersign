// POST /api/client-reply (#400): a client answers the firm's question with the signed link it was sent
// (`Authorization: Bearer <token>`), no account needed. Firm, client and case come from the token, never the body.
// The answer is logged as a client message (action `client_reply`, `note` only): it is never a countersign
// decision and never reaches n8n as signed text. Own check (the link), so it does not call guard().
import { NextResponse } from "next/server";

import { bearerLink, verifyClientLink } from "../../../lib/auth/clientLink";
import { audit } from "../../../lib/auth/session";
import { authStore } from "../../../lib/auth/store";
import { authEnabled } from "../../../lib/auth/types";
import { currentFirm } from "../../../lib/engineOutput";
import { loadedCase as caseById } from "../cases/caseJson";
import { claimClientLink, releaseClientLink, singleUseLinks, surelyUnsaved } from "../../../lib/clientLinkUse";
import { durableStore, record } from "../../../lib/decisionLog";
import { clientCase } from "../../../lib/clientCase";

export const dynamic = "force-dynamic";
const MAX_NOTE = 4000;

// GET returns the one case the signed link claims (#533), so a reply page can render for any client id —
// everything is scoped by the token, and a link still can't read another case or another firm's data.
export async function GET(req: Request) {
  const token = bearerLink(req);
  const link = token ? verifyClientLink(token) : { error: "client link required" };
  if ("error" in link) return NextResponse.json({ error: link.error }, { status: 401 });
  const kase = caseById(link.case);
  if (link.firm !== currentFirm().firmId || !kase || kase.client.id !== link.client) return NextResponse.json({ error: "not found" }, { status: 404 });
  // Only what the client's view shows: never alert text, cant-tell notes or the engine output.
  return NextResponse.json({ case: clientCase(kase) });
}

export async function POST(req: Request) {
  const token = bearerLink(req);
  const link = token ? verifyClientLink(token) : { error: "client link required" };
  if ("error" in link) return NextResponse.json({ error: link.error }, { status: 401 });
  const kase = caseById(link.case);
  if (link.firm !== currentFirm().firmId || !kase || kase.client.id !== link.client) return NextResponse.json({ error: "not found" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (!note || note.length > MAX_NOTE) return NextResponse.json({ error: `note required (at most ${MAX_NOTE} characters)` }, { status: 400 });
  const item = `question:${kase.id}`;
  if (body.item !== undefined && body.item !== item) return NextResponse.json({ error: `this link answers ${item} only` }, { status: 403 });
  // Single-use links (#448): the first reply spends the link; checked last, so a refused request doesn't spend it.
  if (singleUseLinks()) {
    const first = await claimClientLink(link.firm, token!, link.exp).catch(() => null);
    if (first === null) return NextResponse.json({ error: "can't check whether this link was used: try again later" }, { status: 503 });
    if (!first) return NextResponse.json({ error: "this link has already been used to reply: ask the firm for a new one" }, { status: 410 });
  }
  const entry = { item, action: "client_reply", by: kase.client.contact, note, at: new Date().toISOString() };
  const saves = durableStore();
  const log = await record({ ...entry, persisted: false, via: null, id: null });
  // The answer surely did not reach the log: give the link back so the client can send it again (#448).
  if (log.error && singleUseLinks() && surelyUnsaved(log.store, log.error)) await releaseClientLink(link.firm, token!);
  const persisted = !!saves && log.store === saves && !log.error;
  if (authEnabled()) audit(authStore(), { firmId: link.firm, userId: `client:${link.client}`, action: "client_reply", target: item });
  return NextResponse.json({
    persisted, via: persisted ? saves : null, decision: entry, log,
    ...(!persisted && { error: log.error ?? "no durable log on this server: the answer is kept in memory only" }),
  });
}
