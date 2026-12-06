// Server half of the bank profile routes (#457): runs `python -m engine.bank_profiles_cli` from the repo root, as
// /api/intake runs its engine, and names the caller's own firm folder. Never imported by client components.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import type { Caller } from "./auth/guard";
import { firm } from "./firm";

const ROOT = path.resolve(process.cwd(), ".."); // the engine runs from the repo root
const FIRM_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** `<COUNTERSIGN_PROFILES_DIR>/<firmId>`; the firm comes from the session, never the request. */
export function firmProfileDir(who: Caller): string | undefined {
  const config = process.env.COUNTERSIGN_FIRM && path.resolve(ROOT, process.env.COUNTERSIGN_FIRM);
  const firmId: string = who.open ? (config ? JSON.parse(readFileSync(config, "utf8")).id : firm.id) : who.firmId;
  if (!FIRM_ID.test(firmId)) return undefined;
  return path.join(path.resolve(process.env.COUNTERSIGN_PROFILES_DIR ?? ".data/bank_profiles"), firmId);
}

/** Exit 0 → 200, 2 → 400 (refused), 3 → 409 (a built-in id); anything else means the engine could not run (503). */
export function profilesCli(args: string[]): Promise<{ status: number; body: unknown }> {
  const python = process.env.COUNTERSIGN_PYTHON ?? (process.platform === "win32" ? "py" : "python3");
  return new Promise((resolve) => {
    execFile(python, ["-m", "engine.bank_profiles_cli", ...args], { cwd: ROOT, timeout: 30_000, maxBuffer: 1 << 20 },
      (err, stdout) => {
        let body: unknown;
        try { body = JSON.parse(stdout); } catch { body = undefined; }
        const code = !err ? 0 : "code" in err ? err.code : -1;
        if (body && (code === 0 || code === 2 || code === 3)) return resolve({ status: code === 2 ? 400 : code === 3 ? 409 : 200, body });
        resolve({ status: 503, body: { error: "the bank profile engine could not run on this deploy" } });
      });
  });
}
