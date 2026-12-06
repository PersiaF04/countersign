#!/usr/bin/env node
// Prints a one-time invite link (#340): node web/scripts/invite.mjs --firm <id> --role owner [--origin https://…]
// Run it on the server. The token is shown once; the auth file keeps only its SHA-256. Single use, 24 hours.
// Writes the AuthStore file (web/lib/auth/store.ts). Two writers at once can lose an update until SQLite (#339).
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROLES = ["owner", "reviewer", "preparer"];
const DAY_MS = 24 * 60 * 60 * 1000;
// Relative paths resolve from web/, where the server runs, whatever directory this is run from.
export const defaultFile = () => path.resolve(fileURLToPath(new URL("..", import.meta.url)), process.env.COUNTERSIGN_AUTH_FILE ?? ".data/auth.json");

export function createInvite({ file, firm, role, origin, now = new Date() }) {
  if (!/^[\w-]+$/.test(firm ?? "")) throw new Error("--firm <id> is required (letters, digits, - and _)");
  if (!ROLES.includes(role)) throw new Error(`--role must be one of ${ROLES.join(", ")}`);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + DAY_MS).toISOString();
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  data.invites = [...(data.invites ?? []), { tokenHash: createHash("sha256").update(token).digest("hex"), firmId: firm, role, createdBy: null, expiresAt, usedAt: null }];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(data, null, 1));
  fs.renameSync(`${file}.${process.pid}.tmp`, file);
  return { link: `${origin.replace(/\/+$/, "")}/invite?token=${token}`, expiresAt };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const origin = arg("origin") ?? process.env.COUNTERSIGN_ORIGIN ?? "http://localhost:3000";
    const { link, expiresAt } = createInvite({ file: defaultFile(), firm: arg("firm"), role: arg("role"), origin });
    console.log(`${link}\nSingle use, expires ${expiresAt}.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
