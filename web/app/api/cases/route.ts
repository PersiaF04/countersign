import { NextResponse } from "next/server";

import { CASES } from "../../../lib/cases";
import { caseJson, siteBase } from "./caseJson";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const base = siteBase(req);
  return NextResponse.json(CASES.map((c) => caseJson(c, base)));
}
