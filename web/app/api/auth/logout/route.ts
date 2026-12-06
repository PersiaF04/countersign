import { authRoute, signOut } from "../../../../lib/auth/session";
import { authStore } from "../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(async () => signOut(authStore(), req));
