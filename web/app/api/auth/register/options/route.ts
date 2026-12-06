import { NextResponse } from "next/server";

import { registrationOptions } from "../../../../../lib/auth/passkeys";
import { authRoute, fields } from "../../../../../lib/auth/session";
import { authStore } from "../../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(req, async () => {
  const { token, name } = await fields(req, "token", "name");
  return NextResponse.json({ options: await registrationOptions(authStore(), req, token, name.trim().slice(0, 80)) });
});
