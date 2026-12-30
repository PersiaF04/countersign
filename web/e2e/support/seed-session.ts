// Prints `<SESSION_COOKIE>=<token>` for a new session in the LOCAL mirror DB, so demo-film can film the signed-in mirror (#580).
// Run from web/: node --experimental-strip-types e2e/support/seed-session.ts reviewer
// Standalone because Node's type stripping cannot load mirror.ts's extensionless imports; keep in step with seedSession there.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { ROLES, SESSION_COOKIE, SESSION_TTL_MS, type Role } from "../../lib/auth/types.ts";

const MIRROR_DB = path.join(os.tmpdir(), "countersign-mirror-4101.db"); // MIRROR_DB in mirror.ts
const db = process.env.COUNTERSIGN_DB;
if (db !== undefined && path.resolve(db) !== MIRROR_DB) {
  console.error(`Refused: seed-session writes only the local mirror DB (${MIRROR_DB}); unset COUNTERSIGN_DB or set it to that path`);
  process.exit(1);
}
const role = process.argv[2] as Role;
if (!(ROLES as readonly string[]).includes(role)) {
  console.error(`Usage: node --experimental-strip-types e2e/support/seed-session.ts <${ROLES.join("|")}>`);
  process.exit(1);
}
const firmId = JSON.parse(readFileSync(new URL("../../../samples/keane-keith/firm.json", import.meta.url), "utf8")).id as string;
const user = { id: `demo-${role}-${randomUUID()}`, firmId, name: `Demo ${role}`, role, createdAt: new Date().toISOString() };
const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");
const conn = new DatabaseSync(MIRROR_DB);
try {
  conn.exec("PRAGMA busy_timeout = 5000");
  // The two AUTH_SCHEMA tables this needs, word for word.
  conn.exec(`CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, firm_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL, data TEXT NOT NULL);`);
  conn.prepare("INSERT INTO auth_users (id, firm_id, data) VALUES (?, ?, ?)").run(user.id, firmId, JSON.stringify(user));
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  conn.prepare("INSERT INTO auth_sessions (token_hash, expires_at, data) VALUES (?, ?, ?)").run(tokenHash, expiresAt, JSON.stringify({ tokenHash, userId: user.id, firmId, expiresAt }));
} finally {
  conn.close();
}
console.log(`${SESSION_COOKIE}=${token}`);
