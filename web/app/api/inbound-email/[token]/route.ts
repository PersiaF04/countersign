// POST /api/inbound-email/<token> (#227): a provider forwards each email the firm's address receives, raw. The token
// is the firm's secret (COUNTERSIGN_INBOUND_EMAIL_TOKEN) and stands in for guard(): a wrong one is 404, as if the
// route weren't there. The message is stored as a .eml through the engine's intake, which routes it to a client or
// the reviewer's inbox; the store, firm and name come from server config, never from the message.
import { NextResponse } from "next/server";

import { BODY_LIMIT, envelopeRecipients, extractMessage, readCapped, tokenMatches } from "../../../../lib/inboundEmail";
import { configuredFirmId, runIntake } from "../../../../lib/intakeEngine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const err = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!tokenMatches((await params).token, process.env.COUNTERSIGN_INBOUND_EMAIL_TOKEN)) return err("not found", 404);
  const body = await readCapped(req, BODY_LIMIT);
  if (!body) return err("message over 10 MB", 413);
  const got = await extractMessage(body, req.headers.get("content-type") ?? "");
  if ("error" in got) return err(got.error, got.status);
  // Envelope recipients are routing hints only (#567): the engine checks each against the firm's plus-addresses.
  const firmId = configuredFirmId();
  const envelope = envelopeRecipients(req, body, req.headers.get("content-type") ?? "", firmId).map((a) => `--envelope-to=${a}`);
  const out = await runIntake(firmId, got.message, "message.eml",
    ["--channel=email", "--sender=inbound-email", `--received-at=${new Date().toISOString()}`, ...envelope]);
  return NextResponse.json(out.body, { status: out.status });
}
