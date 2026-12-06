// POST /api/bank-profiles (#457): saves a reviewer's column mapping as a profile of the caller's firm, validated by the
// engine against the profile schema (docs/api.md), so the same layout parses on the next upload. Owner or reviewer only.
import { NextResponse } from "next/server";

import { guard, recordAudit } from "../../../lib/auth/guard";
import { firmProfileDir, profilesCli } from "../../../lib/bankProfilesServer";
import type { SaveProfileResponse } from "../../../lib/bankProfiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY = 16 * 1024;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const who = guard(req, "countersign");
  if (who instanceof Response) return who;
  // #492 review: with sign-in off nobody is known, so nobody may change the firm's mappings or go unaudited.
  if (who.open) return bad("saving a mapping needs sign-in on (COUNTERSIGN_AUTH=1)", 404);
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY) return bad("profile over 16 KB", 413);
  const body = (() => { try { return JSON.parse(raw); } catch { return null; } })();
  if (!body || typeof body.profile !== "object" || body.profile === null) return bad("profile required");
  const dir = firmProfileDir(who);
  if (!dir) return bad("firm not known", 404);

  const out = await profilesCli(["save", `--firm-dir=${dir}`, `--profile=${JSON.stringify(body.profile)}`]);
  if (out.status !== 200) return NextResponse.json(out.body, { status: out.status });
  const saved = out.body as SaveProfileResponse;
  recordAudit(who, "bank_profile_saved", saved.profile.id);
  return NextResponse.json(saved, { status: 201 });
}
