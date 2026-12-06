import { NextResponse } from "next/server";

import { caseJson, serverCases, siteBase } from "../caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const c = serverCases().find((k) => k.id === id);
  if (!c) return NextResponse.json({ error: "unknown case" }, { status: 404 });
  return NextResponse.json(caseJson(c, siteBase(req)));
}
