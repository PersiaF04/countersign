import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/guard";
import { loadedFirm } from "../../../../lib/engineOutput";
import { caseJson, serverCases, siteBase } from "../caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const id = (await params).id;
  const mine = who.open || who.firmId === loadedFirm(false).firmId;
  const c = mine ? serverCases(who.open).find((k) => k.id === id) : undefined;
  if (!c) return NextResponse.json({ error: "unknown case" }, { status: 404 });
  return NextResponse.json(caseJson(c, siteBase(req)));
}
