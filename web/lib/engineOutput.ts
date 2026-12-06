// Server only (node:fs). Where the loaded firm's engine output lives, and one client's file read at request time
// (#496, docs/api.md). Auth off is the open demo: the sample firm's committed output in web/public/data only.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { authEnabled } from "./auth/types";
import { caseById, type Case } from "./cases";
import type { EngineCatch } from "./catches";
import { CLIENT_FILES, CLIENT_ID, type ClientFile } from "./clientData";
import { firm as sampleFirm } from "./firm";

const WEB = process.cwd();
const ROOT = path.resolve(WEB, "..");
const PUBLIC = path.join(WEB, "public");
export const PUBLIC_DATA = path.join(PUBLIC, "data");
const SAMPLE = path.join(ROOT, "samples", "keane-keith", "firm.json");

export interface LoadedFirm { firmId: string; firmDir: string; sample: boolean }
/** COUNTERSIGN_FIRM's firm.json (relative to the repo root), else the sample firm's; auth off, always the sample. */
export function loadedFirm(open: boolean): LoadedFirm {
  const config = !open && process.env.COUNTERSIGN_FIRM ? path.resolve(ROOT, process.env.COUNTERSIGN_FIRM) : SAMPLE;
  if (config === SAMPLE) return { firmId: sampleFirm.id, firmDir: path.dirname(SAMPLE), sample: true }; // bundled: no read
  return { firmId: JSON.parse(readFileSync(config, "utf8")).id, firmDir: path.dirname(config), sample: false };
}
/** The firm whose data this server holds: auth off is the open demo (the sample firm); on, the loaded firm. */
export const currentFirm = () => loadedFirm(!authEnabled());
/** A bundled case, only while the sample firm (by id, so a copied config counts) is loaded; never another firm's (#510). */
export const bundledCase = (id: string): Case | undefined => (currentFirm().firmId === sampleFirm.id ? caseById(id) : undefined);

/** The engine's `--out` folder for this firm, or why it can't be served. Never a folder inside web/public with auth on. */
export function outputDir(open: boolean, f: LoadedFirm): string | { error: string } {
  if (open) return PUBLIC_DATA;
  const set = process.env.COUNTERSIGN_OUT;
  if (!set) return f.sample ? PUBLIC_DATA : { error: "COUNTERSIGN_OUT is not set, so this firm's engine output can't be read" };
  const out = path.resolve(WEB, set);
  if (out === PUBLIC || out.startsWith(PUBLIC + path.sep)) return { error: "COUNTERSIGN_OUT is inside web/public, where anyone could read it" };
  return out;
}

/** A client's engine file as it is on disk now; undefined when the client isn't the firm's or the file isn't written. */
export function readClientFile(f: LoadedFirm, out: string, client: string, file: ClientFile): unknown {
  // web/public/data holds only the sample firm's clients (lib/publicData.test.ts), and the demo deploy has no samples/.
  if (!CLIENT_ID.test(client) || (out !== PUBLIC_DATA && !existsSync(path.join(f.firmDir, "clients", client, "client.json")))) return undefined;
  const p = path.join(out, client, CLIENT_FILES[file]);
  if (!existsSync(p)) return undefined;
  const data = JSON.parse(readFileSync(p, "utf8"));
  if (file !== "payment-run") return data;
  const csv = path.join(out, client, "payment_run_held.csv");
  return { ...data, heldCsv: existsSync(csv) ? readFileSync(csv, "utf8") : "" };
}

/** Each client of the firm the engine has written catches.json for, read now (the hold-release check, #479). */
export function firmCatches(f: LoadedFirm, out: string): [string, EngineCatch[]][] {
  const dir = path.join(f.firmDir, "clients");
  return (existsSync(dir) ? readdirSync(dir) : []).flatMap((id): [string, EngineCatch[]][] => {
    const c = readClientFile(f, out, id, "catches");
    return Array.isArray(c) ? [[id, c as EngineCatch[]]] : [];
  });
}
