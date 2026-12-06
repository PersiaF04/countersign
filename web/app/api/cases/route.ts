import { NextResponse } from "next/server";

import { guard, sees } from "../../../lib/auth/guard";
import { CASES } from "../../../lib/cases";
import { firm } from "../../../lib/firm";
import { caseJson, siteBase } from "./caseJson";

export const dynamic = "force-dynamic";

// CASES are the loaded firm's; another firm's session sees none of them.
export async function GET(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const base = siteBase(req);
  return NextResponse.json(sees(who, firm.id) ? CASES.map((c) => caseJson(c, base)) : []);
}
