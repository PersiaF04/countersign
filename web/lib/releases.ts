// Released bank_change holds (#479) for the engine: `python -m engine run` reads the JSON list at
// COUNTERSIGN_RELEASES and marks each named catch `released` (engine/catches/bank_change.py mark_released).
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";

import type { Decision } from "./decisionLog";

/** Appends one release decision; `error` says why the engine won't see it (unset path or a failed write). */
export function appendRelease(d: Decision): { written: boolean; error?: string } {
  const path = process.env.COUNTERSIGN_RELEASES;
  if (!path) return { written: false, error: "COUNTERSIGN_RELEASES not set: the engine keeps the hold until it is" };
  // web/ and the engine run from different folders, so a relative path would name two different files.
  if (!isAbsolute(path)) return { written: false, error: "COUNTERSIGN_RELEASES must be an absolute path" };
  try {
    const all: Decision[] = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
    writeFileSync(`${path}.tmp`, JSON.stringify([...all, d], null, 1));
    renameSync(`${path}.tmp`, path); // whole file or nothing: the engine never reads half a list
    return { written: true };
  } catch (e) {
    return { written: false, error: `releases file not written: ${(e as Error).message}` };
  }
}
