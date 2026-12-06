// The engine's intake as the web routes run it (`python -m engine.intake_cli`, docs/api.md): /api/intake and
// /api/inbound-email/<token> both store through here, so the store, firm and clients come from server config only.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { firm } from "./firm";

const ROOT = path.resolve(process.cwd(), ".."); // the engine runs from the repo root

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

/** The firm this deploy loads: `COUNTERSIGN_FIRM`'s id as the engine reads it, else the sample firm. */
export function configuredFirmId(): string {
  const config = process.env.COUNTERSIGN_FIRM && path.resolve(ROOT, process.env.COUNTERSIGN_FIRM);
  return config ? JSON.parse(readFileSync(config, "utf8")).id : firm.id;
}

/** Stores `data` under the sanitised `name` for `firmId` through the engine. `args` are extra `--key=value` flags. */
export async function runIntake(firmId: string, data: Uint8Array, name: string, args: string[]) {
  const config = process.env.COUNTERSIGN_FIRM && path.resolve(ROOT, process.env.COUNTERSIGN_FIRM);
  const db = process.env.COUNTERSIGN_DB;
  const store = db ? ["--db", path.resolve(db)] : ["--store", path.resolve(process.env.COUNTERSIGN_EVIDENCE_DIR ?? ".data/evidence")];
  const tmp = await mkdtemp(path.join(os.tmpdir(), "intake-"));
  try {
    await writeFile(path.join(tmp, "upload"), data);
    return await engine([...store, "--firm", firmId, "--file", path.join(tmp, "upload"), `--name=${name}`, // "=" so a leading "-" is a value
      ...args, ...(config ? [`--firm-dir=${path.dirname(config)}`] : [])]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
