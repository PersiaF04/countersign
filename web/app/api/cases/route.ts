import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { loadedFirm } from "../../../lib/engineOutput";
import { caseJson, firmCases, siteBase } from "./caseJson";

export const dynamic = "force-dynamic";

// The cases are the loaded firm's (#512); another firm's session sees none of them.
export async function GET(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  if (!who.open && who.firmId !== loadedFirm(false).firmId) return NextResponse.json([]);
  const cases = firmCases(who.open);
  if (!Array.isArray(cases)) return NextResponse.json(cases, { status: 503 });
  const base = siteBase(req);
  return NextResponse.json(cases.map((c) => caseJson(c, base)));
}
