import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { deliveryFirm } from "../../../lib/delivery";
import { PREFLIGHT_IDS, type PreflightReport } from "../../../lib/liveMode";
import { preflight } from "../../../lib/livePreflight";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// GET /api/live-preflight (PREFLIGHT_ROUTE, docs/api.md "Live sending"): owner or reviewer only. With auth off there
// is no reviewer, so it answers 401 and says nothing.
export async function GET(req: Request) {
  const who = guard(req, "countersign");
  if (who instanceof Response) {
    who.headers.set("Cache-Control", "no-store");
    return who;
  }
  if (who.open) return NextResponse.json({ error: "sign in required" }, { status: 401, headers: NO_STORE });
  const checks = preflight(process.env, deliveryFirm());
  const ok = PREFLIGHT_IDS.every((id) => checks.some((c) => c.id === id && c.ok));
  const report: PreflightReport = { ok, checks };
  return NextResponse.json(report, { headers: NO_STORE });
}
