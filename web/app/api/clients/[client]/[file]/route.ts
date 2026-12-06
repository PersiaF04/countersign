// GET /api/clients/:client/:file (#496, docs/api.md): one client's engine output, read from disk on each request,
// for the session's firm only. Another firm, an unknown client or an unwritten file all answer 404.
import { NextResponse } from "next/server";

import { guard } from "../../../../../lib/auth/guard";
import { isClientFile } from "../../../../../lib/clientData";
import { loadedFirm, outputDir, readClientFile } from "../../../../../lib/engineOutput";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function GET(req: Request, { params }: { params: Promise<{ client: string; file: string }> }) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const { client, file } = await params;
  const f = loadedFirm(who.open);
  if (!who.open && who.firmId !== f.firmId) return json({ error: "not found" }, 404);
  const out = outputDir(who.open, f);
  if (typeof out !== "string") return json(out, 503);
  const data = isClientFile(file) ? readClientFile(f, out, client, file) : undefined;
  return data === undefined ? json({ error: "not found" }, 404) : json(data);
}
