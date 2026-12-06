import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/guard";
import { AuthError } from "../../../../lib/auth/passkeys";
import { authRoute } from "../../../../lib/auth/session";
import { authStore } from "../../../../lib/auth/store";
import type { TeamResponse } from "../../../../lib/auth/types";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => authRoute(req, async () => {
  const who = guard(req, "readTeam");
  if (who instanceof Response) return who;
  if (who.open) throw new AuthError(404, "sign-in is off");
  const members = authStore().listUsers(who.firmId).map(({ id, name, role, createdAt }) => ({ id, name, role, createdAt }));
  return NextResponse.json({ members } satisfies TeamResponse);
});
