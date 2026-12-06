// POST /api/client-links (#452): a reviewer or owner issues a signed client-reply link (#400) for one case of
// one client in their own firm. firmId comes from the session; the base URL from COUNTERSIGN_ORIGIN, never the
// request Host, so a spoofed Host can't point the link elsewhere. The token sits in the URL #fragment, so it
// never reaches server logs or a Referer.
import { NextResponse } from "next/server";

import { CLIENT_LINK_MAX_MS, signClientLink } from "../../../lib/auth/clientLink";
import { guard, recordAudit } from "../../../lib/auth/guard";
import { singleUseUnavailable } from "../../../lib/clientLinkUse";
import type { ClientLinkResponse } from "../../../lib/auth/types";
import { loadedCase as caseById } from "../cases/caseJson";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const who = guard(req, "issueClientLink", true);
  if (who instanceof Response) return who;
  if (who.open) return fail(404, "client links need sign-in on (COUNTERSIGN_AUTH=1): with it off every page is already open");
  const body = await req.json().catch(() => null);
  if (typeof body?.client !== "string" || typeof body?.case !== "string" || !body.client || !body.case) {
    return fail(400, "client and case required");
  }
  const kase = caseById(body.case);
  if (!kase || kase.client.id !== body.client) return fail(404, "not found");
  const origin = process.env.COUNTERSIGN_ORIGIN?.replace(/\/+$/, "");
  if (!origin) return fail(503, "COUNTERSIGN_ORIGIN is not set, so a client link has no public address");
  const noStore = singleUseUnavailable();
  if (noStore) return fail(503, noStore);
  const now = Date.now(), exp = now + CLIENT_LINK_MAX_MS;
  let token: string;
  try {
    token = signClientLink({ firm: who.firmId, client: kase.client.id, case: kase.id }, CLIENT_LINK_MAX_MS, now);
  } catch (e) {
    return fail(503, (e as Error).message);
  }
  recordAudit(who, "client_link_issued", `question:${kase.id}`, `client:${kase.client.id}`);
  const url = `${origin}/client/${encodeURIComponent(kase.client.id)}#case=${encodeURIComponent(kase.id)}&link=${token}`;
  return NextResponse.json({ url, expires: new Date(exp).toISOString() } satisfies ClientLinkResponse);
}
