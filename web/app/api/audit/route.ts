import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { authStore } from "../../../lib/auth/store";
import type { AuditResponse } from "../../../lib/auth/types";

export const dynamic = "force-dynamic";

// The firm's audit log, newest first: sign-ins, decisions, uploads and invites. Owners only.
export async function GET(req: Request) {
  const who = guard(req, "readAudit");
  if (who instanceof Response) return who;
  if (who.open) return NextResponse.json({ error: "the audit log needs COUNTERSIGN_AUTH=1" }, { status: 404 });
  return NextResponse.json({ rows: authStore().listAudit(who.firmId).slice(0, 500) } satisfies AuditResponse);
}
