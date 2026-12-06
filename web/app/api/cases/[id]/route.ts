import { NextResponse } from "next/server";

import { guard, sees } from "../../../../lib/auth/guard";
import { caseById } from "../../../../lib/cases";
import { firm } from "../../../../lib/firm";
import { caseJson, siteBase } from "../caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const c = sees(who, firm.id) ? caseById((await params).id) : undefined;
  if (!c) return NextResponse.json({ error: "unknown case" }, { status: 404 });
  return NextResponse.json(caseJson(c, siteBase(req)));
}
