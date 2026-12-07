// POST /api/client-reply (#400): a client answers the firm's question with the signed link it was sent
// (`Authorization: Bearer <token>`), no account needed. Firm, client and case come from the token, never the body.
// The answer is logged as a client message (action `client_reply`, `note` only): it is never a countersign
// decision and never reaches n8n as signed text. Own check (the link), so it does not call guard().
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { bearerLink, verifyClientLink } from "../../../lib/auth/clientLink";
import { firm as sampleFirm } from "../../../lib/firm";
import { audit } from "../../../lib/auth/session";
import { authStore } from "../../../lib/auth/store";
import { authEnabled } from "../../../lib/auth/types";
import { currentFirm } from "../../../lib/engineOutput";
import { loadedCase as caseById } from "../cases/caseJson";
import { durableStore, record } from "../../../lib/decisionLog";

export const dynamic = "force-dynamic";
const MAX_NOTE = 4000;

// GET returns the reply surface the signed link claims (#533): the client's identity, the one question and
// its why and due — the auth contract is "question only: no figures, no countersign" (docs/auth.md), so the
// verdict, figures, alerts and engine internals never leave the server for a link holder.
export async function GET(req: Request) {
  const token = bearerLink(req);
  const link = token ? verifyClientLink(token) : { error: "client link required" };
  if ("error" in link) return NextResponse.json({ error: link.error }, { status: 401 });
  const kase = caseById(link.case);
  const f = currentFirm();
  if (link.firm !== f.firmId || !kase || kase.client.id !== link.client) return NextResponse.json({ error: "not found" }, { status: 404 });
  const name = f.sample ? sampleFirm.name : firmName(f.firmDir);
  return NextResponse.json({
    firm: { name },
    client: { id: kase.client.id, name: kase.client.name, contact: kase.client.contact },
    case: { id: kase.id, title: kase.title, question: kase.question ?? null, due: kase.due ?? null },
    expires: new Date(link.exp).toISOString(),
  });
}

// A real firm's display name lives in its own firm.json; sample reads the bundled one. Neither is optional
// data — a link holder sees only this name.
function firmName(dir: string): string {
  try { return JSON.parse(readFileSync(path.join(dir, "firm.json"), "utf8")).name ?? ""; } catch { return ""; }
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
  const entry = { item, action: "client_reply", by: kase.client.contact, note, at: new Date().toISOString() };
  const saves = durableStore();
  const log = await record({ ...entry, persisted: false, via: null, id: null });
  const persisted = !!saves && log.store === saves && !log.error;
  if (authEnabled()) audit(authStore(), { firmId: link.firm, userId: `client:${link.client}`, action: "client_reply", target: item });
  return NextResponse.json({
    persisted, via: persisted ? saves : null, decision: entry, log,
    ...(!persisted && { error: log.error ?? "no durable log on this server: the answer is kept in memory only" }),
  });
}
