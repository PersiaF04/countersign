import { verifyAuthentication } from "../../../../../lib/auth/passkeys";
import { authRoute, fields, signIn } from "../../../../../lib/auth/session";
import { authStore } from "../../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(req, async () => {
  const store = authStore();
  return signIn(store, await verifyAuthentication(store, req, (await fields(req)).response));
});
