import { NextResponse } from "next/server";

import { current, signedIn } from "../../../../lib/auth/session";
import { authStore } from "../../../../lib/auth/store";
import { authEnabled, type SessionResponse } from "../../../../lib/auth/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!authEnabled()) return NextResponse.json({ authEnabled: false } satisfies SessionResponse);
  const me = current(authStore(), req);
  return me ? NextResponse.json(signedIn(me.user)) : NextResponse.json({ error: "not signed in" }, { status: 401 });
}
