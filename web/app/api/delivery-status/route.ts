import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { deliveryStatus, SIGN_IN_TO_SEND } from "../../../lib/delivery";
import { serverCases } from "../cases/caseJson";

export const dynamic = "force-dynamic";

// GET /api/delivery-status?client=<id>: whether a countersigned reply can be sent to this client right now
// (engine/CONTRACT.md). The UI promises a send only when `ready` is true.
export async function GET(req: Request) {
  const caller = guard(req, undefined, true); // the loaded firm's clients only
  if (caller instanceof Response) return caller;
  const id = new URL(req.url).searchParams.get("client")?.trim();
  if (!id) return NextResponse.json({ channel: null, ready: false, reason: "No client given" }, { status: 400 });
  const client = serverCases(caller.open).find((c) => c.client.id === id)?.client;
  if (!client) return NextResponse.json({ channel: null, ready: false, reason: "Unknown client" }, { status: 404 });
  const who = (client.contact || client.name).split(" ")[0];
  const status = await deliveryStatus(id, who);
  // /api/decisions sends only for a signed-in reviewer (#412), so with sign-in off nothing can be sent (#443).
  if (caller.open && status.ready) return NextResponse.json({ ...status, ready: false, reason: SIGN_IN_TO_SEND });
  return NextResponse.json(status);
}
