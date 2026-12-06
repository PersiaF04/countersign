#!/usr/bin/env node
// Prints a one-time invite link (#340): node web/scripts/invite.mjs --firm <id> --role owner [--origin https://…]
// Run it on the server. The token is shown once; the store keeps only its SHA-256. Single use, 24 hours.
// With COUNTERSIGN_DB set it inserts into the SQLite AuthStore (web/lib/auth/storeSqlite.ts) in one statement,
// so it can run while the server writes (#368). Otherwise it rewrites the dev JSON file, one writer at a time.
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROLES = ["owner", "reviewer", "preparer"];
const DAY_MS = 24 * 60 * 60 * 1000;
// Same statement as in AUTH_SCHEMA, web/lib/auth/storeSqlite.ts.
const INVITES = "CREATE TABLE IF NOT EXISTS auth_invites (token_hash TEXT PRIMARY KEY, firm_id TEXT NOT NULL, data TEXT NOT NULL);";
// Relative paths resolve from web/, where the server runs, whatever directory this is run from.
const fromWeb = (p) => path.resolve(fileURLToPath(new URL("..", import.meta.url)), p);
export const defaultFile = () => fromWeb(process.env.COUNTERSIGN_AUTH_FILE ?? ".data/auth.json");
export const defaultDb = () => (process.env.COUNTERSIGN_DB ? fromWeb(process.env.COUNTERSIGN_DB) : undefined);

function insert(dbPath, invite) {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  // A new database is created owner-only, as openDb in web/lib/caseStoreSqlite.ts does.
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  try {
    fs.closeSync(fs.openSync(dbPath, "wx", 0o600));
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; ${INVITES}`);
    db.prepare("INSERT INTO auth_invites (token_hash, firm_id, data) VALUES (?, ?, ?)").run(invite.tokenHash, invite.firmId, JSON.stringify(invite));
  } finally {
    db.close();
  }
}

export function createInvite({ file, db, firm, role, origin, now = new Date() }) {
  if (!/^[\w-]+$/.test(firm ?? "")) throw new Error("--firm <id> is required (letters, digits, - and _)");
  if (!ROLES.includes(role)) throw new Error(`--role must be one of ${ROLES.join(", ")}`);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + DAY_MS).toISOString();
  const invite = { tokenHash: createHash("sha256").update(token).digest("hex"), firmId: firm, role, createdBy: null, expiresAt, usedAt: null };
  if (db) {
    insert(db, invite);
  } else {
    const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    data.invites = [...(data.invites ?? []), invite];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(data, null, 1));
    fs.renameSync(`${file}.${process.pid}.tmp`, file);
  }
  return { link: `${origin.replace(/\/+$/, "")}/invite?token=${token}`, expiresAt };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const origin = arg("origin") ?? process.env.COUNTERSIGN_ORIGIN ?? "http://localhost:3000";
    const { link, expiresAt } = createInvite({ file: defaultFile(), db: defaultDb(), firm: arg("firm"), role: arg("role"), origin });
    console.log(`${link}\nSingle use, expires ${expiresAt}.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
