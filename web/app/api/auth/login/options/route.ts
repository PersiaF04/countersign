import { NextResponse } from "next/server";

import { authenticationOptions } from "../../../../../lib/auth/passkeys";
import { authRoute } from "../../../../../lib/auth/session";
import { authStore } from "../../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(req, async () => NextResponse.json({ options: await authenticationOptions(authStore(), req) }));
