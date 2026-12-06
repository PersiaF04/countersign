// GET and POST /api/client-reply (#400, #533). POST: a client answers the firm's question with the signed link it was sent
// (`Authorization: Bearer <token>`), no account needed. Firm, client and case come from the token, never the body.
// The answer is logged as a client message (action `client_reply`, `note` only): it is never a countersign
// decision and never reaches n8n as signed text. Own check (the link), so it does not call guard().
// GET (#533) gives the reply page what the link lets the client see: the firm, the client and the case question,
// no figures. It never claims a single-use link: only a POST spends one.
import { NextResponse } from "next/server";

import { bearerLink, verifyClientLink, type ClientLink } from "../../../lib/auth/clientLink";
import { audit } from "../../../lib/auth/session";
import { authStore } from "../../../lib/auth/store";
import { authEnabled, type ClientReplyView } from "../../../lib/auth/types";
import { currentFirm } from "../../../lib/engineOutput";
import type { Case } from "../../../lib/cases";
import { loadedCase as caseById } from "../cases/caseJson";
import { claimClientLink, releaseClientLink, singleUseLinks, singleUseUnavailable, surelyUnsaved } from "../../../lib/clientLinkUse";
import { durableStore, record } from "../../../lib/decisionLog";

export const dynamic = "force-dynamic";
const MAX_NOTE = 4000;

type Checked = { token: string; link: ClientLink; kase: Case };
/** The link and its case, or the refusal: 401 for a missing, tampered or expired link, 404 for another firm, client or case. */
function checkLink(req: Request): Checked | Response {
  const token = bearerLink(req);
  const link = token ? verifyClientLink(token) : { error: "client link required" };
  if ("error" in link) return NextResponse.json({ error: link.error }, { status: 401 });
  const kase = caseById(link.case);
  if (link.firm !== currentFirm().firmId || !kase || kase.client.id !== link.client) return NextResponse.json({ error: "not found" }, { status: 404 });
  return { token: token!, link, kase };
}

export async function GET(req: Request) {
  const ok = checkLink(req);
  if (ok instanceof Response) return ok;
  const noStore = singleUseUnavailable();
  if (noStore) return NextResponse.json({ error: noStore }, { status: 503 });
  const { link, kase } = ok, { client } = kase;
  return NextResponse.json({
    firm: { name: currentFirm().name },
    client: { id: client.id, name: client.name, contact: client.contact },
    case: { id: kase.id, title: kase.title ?? kase.ask.text, question: kase.question?.text ?? null, why: kase.question?.why ?? null, due: kase.due ?? null },
    expires: new Date(link.exp).toISOString(),
  } satisfies ClientReplyView, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const ok = checkLink(req);
  if (ok instanceof Response) return ok;
  const { token, link, kase } = ok;
  const body = await req.json().catch(() => null);
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (!note || note.length > MAX_NOTE) return NextResponse.json({ error: `note required (at most ${MAX_NOTE} characters)` }, { status: 400 });
  const item = `question:${kase.id}`;
  if (body.item !== undefined && body.item !== item) return NextResponse.json({ error: `this link answers ${item} only` }, { status: 403 });
  // Single-use links (#448): the first reply spends the link; checked last, so a refused request doesn't spend it.
  if (singleUseLinks()) {
    const first = await claimClientLink(link.firm, token, link.exp).catch(() => null);
    if (first === null) return NextResponse.json({ error: "can't check whether this link was used: try again later" }, { status: 503 });
    if (!first) return NextResponse.json({ error: "this link has already been used to reply: ask the firm for a new one" }, { status: 410 });
  }
  const entry = { item, action: "client_reply", by: kase.client.contact, note, at: new Date().toISOString() };
  const saves = durableStore();
  const log = await record({ ...entry, persisted: false, via: null, id: null });
  // The answer surely did not reach the log: give the link back so the client can send it again (#448).
  if (log.error && singleUseLinks() && surelyUnsaved(log.store, log.error)) await releaseClientLink(link.firm, token);
  const persisted = !!saves && log.store === saves && !log.error;
  if (authEnabled()) audit(authStore(), { firmId: link.firm, userId: `client:${link.client}`, action: "client_reply", target: item });
  return NextResponse.json({
    persisted, via: persisted ? saves : null, decision: entry, log,
    ...(!persisted && { error: log.error ?? "no durable log on this server: the answer is kept in memory only" }),
  });
}
