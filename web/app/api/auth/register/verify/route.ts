import { verifyRegistration } from "../../../../../lib/auth/passkeys";
import { authRoute, fields, signIn } from "../../../../../lib/auth/session";
import { authStore } from "../../../../../lib/auth/store";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => authRoute(req, async () => {
  const b = await fields(req, "token");
  const store = authStore();
  return signIn(store, await verifyRegistration(store, req, b.token, b.response));
});
