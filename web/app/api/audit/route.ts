import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { authStore } from "../../../lib/auth/store";
import type { AuditResponse } from "../../../lib/auth/types";

export const dynamic = "force-dynamic";

const PAGE = 500;

// The firm's audit log, newest first: sign-ins, decisions, uploads and invites. Owners only.
// Pages of 500; `next` is the offset of the following page, absent on the last one.
export async function GET(req: Request) {
  const who = guard(req, "readAudit");
  if (who instanceof Response) return who;
  if (who.open) return NextResponse.json({ error: "the audit log needs COUNTERSIGN_AUTH=1" }, { status: 404 });
  const offset = Math.max(0, Number.parseInt(new URL(req.url).searchParams.get("offset") ?? "0", 10) || 0);
  const all = authStore().listAudit(who.firmId);
  const rows = all.slice(offset, offset + PAGE);
  return NextResponse.json({ rows, ...(offset + PAGE < all.length && { next: offset + PAGE }) } satisfies AuditResponse);
}
