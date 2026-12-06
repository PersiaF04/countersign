import { NextResponse } from "next/server";

import { caseJson, serverCases, siteBase } from "./caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const base = siteBase(req);
  return NextResponse.json(serverCases().map((c) => caseJson(c, base)));
}
