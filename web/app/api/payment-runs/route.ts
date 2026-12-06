// POST /api/payment-runs (#461): check a payment run from the browser (docs/api.md). Validates here, then runs
// `python -m engine payments` on a temp copy and returns payment_run.json plus the held lines. Nothing is stored.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { NextResponse } from "next/server";

import { guard, recordAudit } from "../../../lib/auth/guard";
import { sanitiseName } from "../../../lib/intake";
import { RUN_AUDIT_ACTION, RUN_MAX_BYTES, auditDetail, runFileType, type PaymentRun, type PaymentRunResponse } from "../../../lib/paymentRuns";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const ROOT = path.resolve(process.cwd(), ".."); // the engine runs from the repo root
const SAMPLE = path.join(ROOT, "samples", "keane-keith", "firm.json");
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: FormDataEntryValue | null | undefined) => (typeof v === "string" ? v.trim() : "");

type Ran = { ok: true } | { ok: false; status: number; error: string };

/** Runs the engine. A ValueError about the uploaded file is the file's fault (400); not starting is 503. */
function engine(args: string[], name: string, open: boolean): Promise<Ran> {
  // The open demo reads the sample firm's own pack: no deploy override can point it at private evidence.
  const env: NodeJS.ProcessEnv = open ? <NodeJS.ProcessEnv>Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^COUNTERSIGN_(PACK|DB|FILES|FIRM)$/.test(k))) : process.env;
  const python = process.env.COUNTERSIGN_PYTHON ?? (process.platform === "win32" ? "py" : "python3");
  return new Promise((resolve) => {
    execFile(python, ["-m", "engine", "payments", ...args], { cwd: ROOT, env, timeout: 30_000, maxBuffer: 1 << 20 }, (err, _out, stderr) => {
      if (!err) return resolve({ ok: true });
      if ("code" in err && typeof err.code === "string") return resolve({ ok: false, status: 503, error: "Python is not available on this deploy, so the payment-run check can't run here" });
      const why = /^ValueError: (.*)$/m.exec(String(stderr))?.[1];
      if (why?.startsWith(`${name}:`)) return resolve({ ok: false, status: 400, error: why });
      if (/^UnicodeDecodeError: /m.test(String(stderr))) return resolve({ ok: false, status: 400, error: `${name}: not UTF-8 text` });
      if (/^KeyError: /m.test(String(stderr))) return resolve({ ok: false, status: 400, error: `${name}: a column the check needs is missing (payee, amount)` });
      if (/'NoneType' object has no attribute 'strip'/.test(String(stderr))) return resolve({ ok: false, status: 400, error: `${name}: a row has more fields than the header` });
      resolve({ ok: false, status: 503, error: "the payment-run check could not run on this deploy" });
    });
  });
}

export async function POST(req: Request) {
  const who = guard(req, "upload");
  if (who instanceof Response) return who;
  const length = req.headers.get("content-length"); // required, so a chunked body is never buffered unbounded
  if (!length) return bad("Content-Length required", 411);
  if (Number(length) > RUN_MAX_BYTES + 64 * 1024) return bad("file over 5 MB", 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof Blob) || file.size === 0) return bad("multipart 'file' required");
  if (file.size > RUN_MAX_BYTES) return bad("file over 5 MB", 413);
  const name = sanitiseName(file instanceof File ? file.name : "");
  const data = new Uint8Array(await file.arrayBuffer());
  if (!runFileType(name, data)) return bad("type not allowed: a .csv, or a Standard 18 .txt", 415);

  const client = str(form.get("client")), date = str(form.get("date"));
  if (!client) return bad("client required");
  if (date && (!DAY.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) return bad("date must be YYYY-MM-DD");
  // Auth off is the public demo: the sample firm only. On: the loaded firm, and only for its own session.
  const config = who.open ? SAMPLE : process.env.COUNTERSIGN_FIRM ? path.resolve(ROOT, process.env.COUNTERSIGN_FIRM) : SAMPLE;
  const firmDir = path.dirname(config);
  if (!who.open && JSON.parse(readFileSync(config, "utf8")).id !== who.firmId) return bad("not found", 404);
  if (!ID.test(client) || !existsSync(path.join(firmDir, "clients", client, "client.json"))) return bad("unknown client", 404);

  const tmp = await mkdtemp(path.join(os.tmpdir(), "payment-run-"));
  try {
    await writeFile(path.join(tmp, name), data);
    const store = who.open ? undefined : process.env.COUNTERSIGN_EVIDENCE_DIR;
    const ran = await engine([`--client=${path.join(firmDir, "clients", client)}`, `--run=${path.join(tmp, name)}`, `--out=${path.join(tmp, "out")}`,
      ...(date ? [`--today=${date}`] : []), ...(store ? [`--store=${path.resolve(store)}`] : [])], name, who.open);
    if (!ran.ok) return bad(ran.error, ran.status);
    const out = path.join(tmp, "out", client);
    const run = JSON.parse(await readFile(path.join(out, "payment_run.json"), "utf8")) as PaymentRun;
    if (!run.run.lines) return bad(`${name}: no payment lines (a .csv needs a header row: payee, sort_code, account, iban, amount, reference, invoice)`);
    const body: PaymentRunResponse = { ...run, heldCsv: await readFile(path.join(out, "payment_run_held.csv"), "utf8") };
    recordAudit(who, RUN_AUDIT_ACTION, `client:${client}`, auditDetail(run));
    return NextResponse.json(body);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
