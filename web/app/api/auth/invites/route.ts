import { NextResponse } from "next/server";

import { guard, recordAudit } from "../../../../lib/auth/guard";
import { AuthError, relyingParty } from "../../../../lib/auth/passkeys";
import { authRoute, fields } from "../../../../lib/auth/session";
import { authStore, newToken, sha256 } from "../../../../lib/auth/store";
import { INVITE_TTL_MS, ROLES, type CreateInviteResponse, type Role } from "../../../../lib/auth/types";

export const dynamic = "force-dynamic";

// An owner invites someone to their own firm; the token is in the link once and stored only as a hash.
export const POST = (req: Request) => authRoute(req, async () => {
  const who = guard(req, "invite");
  if (who instanceof Response) return who;
  if (who.open) throw new AuthError(404, "sign-in is off");
  const { role } = await fields(req, "role");
  if (!ROLES.includes(role as Role)) throw new AuthError(400, `role must be one of ${ROLES.join(", ")}`);
  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  authStore().putInvite({ tokenHash: sha256(token), firmId: who.firmId, role: role as Role, createdBy: who.user.id, expiresAt, usedAt: null });
  recordAudit(who, "invite", role);
  return NextResponse.json({ link: `${relyingParty(req).origin}/invite?token=${token}`, role: role as Role, expiresAt } satisfies CreateInviteResponse);
});
