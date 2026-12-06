import { NextResponse } from "next/server";

import { guard } from "../../../lib/auth/guard";
import { CASES } from "../../../lib/cases";
import { deliveryStatus } from "../../../lib/delivery";

export const dynamic = "force-dynamic";

// GET /api/delivery-status?client=<id>: whether a countersigned reply can be sent to this client right now
// (engine/CONTRACT.md). The UI promises a send only when `ready` is true.
export async function GET(req: Request) {
  const caller = guard(req, undefined, true); // the loaded firm's clients only
  if (caller instanceof Response) return caller;
  const id = new URL(req.url).searchParams.get("client")?.trim();
  if (!id) return NextResponse.json({ channel: null, ready: false, reason: "No client given" }, { status: 400 });
  const client = CASES.find((c) => c.client.id === id)?.client;
  if (!client) return NextResponse.json({ channel: null, ready: false, reason: "Unknown client" }, { status: 404 });
  const who = (client.contact || client.name).split(" ")[0];
  return NextResponse.json(await deliveryStatus(id, who));
}
