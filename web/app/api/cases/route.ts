import { NextResponse } from "next/server";

import { guard, sees } from "../../../lib/auth/guard";
import { firm } from "../../../lib/firm";
import { caseJson, serverCases, siteBase } from "./caseJson";

export const dynamic = "force-dynamic";

// The cases are the loaded firm's; another firm's session sees none of them.
export async function GET(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const base = siteBase(req);
  return NextResponse.json(sees(who, firm.id) ? serverCases().map((c) => caseJson(c, base)) : []);
}
