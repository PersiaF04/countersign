import { authRoute, signOut } from "../../../../lib/auth/session";
import { authStore } from "../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(req, async () => signOut(authStore(), req));
