// POST /api/intake (#330): one door for every channel's files (docs/api.md). Validates here, then stores through the
// engine's intake (`python -m engine.intake_cli`), which returns where the item belongs. Nothing is approved here:
// a match is a proposal and `needs_review` is always true.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { NextResponse } from "next/server";

import { guard, recordAudit } from "../../../lib/auth/guard";
import { firm } from "../../../lib/firm";
import { CHANNELS, MAX_BYTES, fileType, sanitiseName, type Channel, type IntakeRead, type IntakeResponse } from "../../../lib/intake";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const ROOT = path.resolve(process.cwd(), ".."); // the engine runs from the repo root
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function checkRead(raw: string): IntakeRead | undefined {
  const r: Partial<IntakeRead> = (() => { try { return JSON.parse(raw) ?? {}; } catch { return {}; } })();
  const okDate = r?.date === null || (typeof r?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date));
  if (!Number.isSafeInteger(r?.amount_pence) || (r.amount_pence as number) <= 0 || !okDate) return undefined;
  if (typeof r.supplier !== "string" || !r.supplier.trim() || r.supplier.length > 200) return undefined;
  if (r.replayed !== undefined && typeof r.replayed !== "boolean") return undefined;
  return { amount_pence: r.amount_pence as number, date: r.date as string | null, supplier: r.supplier, replayed: r.replayed };
}

/** Runs the engine; exit 2 is the engine refusing the request (400), anything else means it could not run (503). */
function engine(args: string[]): Promise<{ status: number; body: unknown }> {
  const python = process.env.COUNTERSIGN_PYTHON ?? (process.platform === "win32" ? "py" : "python3");
  return new Promise((resolve) => {
    execFile(python, ["-m", "engine.intake_cli", ...args], { cwd: ROOT, timeout: 30_000, maxBuffer: 1 << 20 },
      (err, stdout) => {
        let body: unknown;
        try { body = JSON.parse(stdout); } catch { body = undefined; }
        if (!err && body) return resolve({ status: 200, body });
        if (err && "code" in err && err.code === 2 && body) return resolve({ status: 400, body });
        resolve({ status: 503, body: { error: "the intake engine could not run on this deploy" } });
      });
  });
}

export async function POST(req: Request) {
  const who = guard(req, "upload");
  if (who instanceof Response) return who;
  const length = req.headers.get("content-length"); // required, so a chunked body is never buffered unbounded
  if (!length) return bad("Content-Length required", 411);
  if (Number(length) > MAX_BYTES + 64 * 1024) return bad("file over 10 MB", 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof Blob) || file.size === 0) return bad("multipart 'file' required");
  if (file.size > MAX_BYTES) return bad("file over 10 MB", 413);
  const name = sanitiseName(file instanceof File ? file.name : "");
  const data = new Uint8Array(await file.arrayBuffer());
  if (!fileType(name, data.subarray(0, 16))) return bad("type not allowed: jpg, png, heic, pdf, eml or csv", 415);

  const channel = str(form.get("channel")) as Channel, client = str(form.get("client"));
  const sender = str(form.get("sender")).slice(0, 200), receivedAt = str(form.get("received_at"));
  if (!CHANNELS.includes(channel)) return bad(`channel must be one of ${CHANNELS.join(", ")}`);
  if (!sender) return bad("sender required");
  if (!ISO_TIME.test(receivedAt) || Number.isNaN(Date.parse(receivedAt))) return bad("received_at must be an ISO 8601 time");
  if (client && !ID.test(client)) return bad("unknown client");
  const rawRead = str(form.get("read"));
  const read = rawRead ? checkRead(rawRead) : undefined;
  if (rawRead && !read) return bad("read must be {amount_pence, date, supplier, replayed?}");

  const config = process.env.COUNTERSIGN_FIRM && path.resolve(ROOT, process.env.COUNTERSIGN_FIRM); // as the engine reads it
  const firmId = who.open ? (config ? JSON.parse(readFileSync(config, "utf8")).id : firm.id) : who.firmId; // never from the request
  const db = process.env.COUNTERSIGN_DB;
  const store = db ? ["--db", path.resolve(db)] : ["--store", path.resolve(process.env.COUNTERSIGN_EVIDENCE_DIR ?? ".data/evidence")];
  const tmp = await mkdtemp(path.join(os.tmpdir(), "intake-"));
  try {
    await writeFile(path.join(tmp, "upload"), data);
    const out = await engine([...store, "--firm", firmId, "--file", path.join(tmp, "upload"), `--name=${name}`, // "=" so a leading "-" is a value
      `--channel=${channel}`, `--sender=${sender}`, `--received-at=${receivedAt}`, ...(config ? [`--firm-dir=${path.dirname(config)}`] : []),
      ...(client ? [`--client=${client}`] : []), ...(read ? [`--read=${JSON.stringify(read)}`] : [])]);
    if (out.status === 200) recordAudit(who, "upload", (out.body as IntakeResponse).id, `${channel} ${name}`);
    return NextResponse.json(out.body, { status: out.status });
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
