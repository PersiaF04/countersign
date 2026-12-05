import { NextResponse } from "next/server";

import { caseById } from "../../../../lib/cases";
import { caseJson, siteBase } from "../caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = caseById((await params).id);
  if (!c) return NextResponse.json({ error: "unknown case" }, { status: 404 });
  return NextResponse.json(caseJson(c, siteBase(req)));
}
