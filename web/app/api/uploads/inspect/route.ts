// POST /api/uploads/inspect (#457): which saved bank profile fits an uploaded CSV, or the engine's unknown-layout
// shape for the column-mapping screen (docs/api.md). Built-in and the caller's firm's profiles only. Nothing is stored.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/guard";
import { firmProfileDir, profilesCli } from "../../../../lib/bankProfilesServer";
import { MAX_BYTES, fileType, sanitiseName } from "../../../../lib/intake";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const who = guard(req, "upload");
  if (who instanceof Response) return who;
  const length = req.headers.get("content-length");
  if (!length) return bad("Content-Length required", 411);
  if (Number(length) > MAX_BYTES + 64 * 1024) return bad("file over 10 MB", 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) return bad("multipart 'file' required");
  if (file.size > MAX_BYTES) return bad("file over 10 MB", 413);
  const name = sanitiseName(file instanceof File ? file.name : "");
  const data = new Uint8Array(await file.arrayBuffer());
  if (fileType(name, data.subarray(0, 16)) !== "csv") return bad("only a .csv bank statement can be inspected", 415);
  const dir = firmProfileDir(who);
  if (!dir) return bad("firm not known", 404);

  const tmp = await mkdtemp(path.join(os.tmpdir(), "inspect-"));
  try {
    await writeFile(path.join(tmp, "upload.csv"), data);
    const out = await profilesCli(["inspect", "--file", path.join(tmp, "upload.csv"), `--firm-dir=${dir}`, `--name=${name}`]);
    return NextResponse.json(out.body, { status: out.status === 409 ? 400 : out.status });
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
