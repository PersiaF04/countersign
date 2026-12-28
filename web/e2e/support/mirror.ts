// The mirror harness (#580): a second `next start` with auth on and live sending pointed at fakeN8n.mjs.
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

import { newToken, sha256 } from "../../lib/auth/store";
import { AUTH_SCHEMA } from "../../lib/auth/storeSqlite";
import { SESSION_COOKIE, SESSION_TTL_MS, type Role, type User } from "../../lib/auth/types";
import { firm } from "../../lib/firm";

export const FAKE_N8N_PORT = 4100;
export const MIRROR_PORT = 4101;
export const FAKE_N8N_URL = `http://127.0.0.1:${FAKE_N8N_PORT}`;
export const MIRROR_URL = `http://127.0.0.1:${MIRROR_PORT}`;
/** Shared by the fake and the mirror only; not a real credential. */
export const FAKE_N8N_SECRET = "fake-n8n-test-only";
export const TEST_CHAT_ID = "-100777";
export const PHONE_VIEWPORT = { width: 390, height: 844 };
export const LARKHALL = "larkhall";

/** A short run-unique string. The mirror keeps one send per decision id, so a reused text sends only once per process. */
export function uniqueRef(): string {
  return `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
}
// Fixed (not per-process) so the config, the workers and the server all agree on it.
export const MIRROR_DB = path.join(os.tmpdir(), `countersign-mirror-${MIRROR_PORT}.db`);

export const mirrorEnv: Record<string, string> = {
  COUNTERSIGN_AUTH: "1",
  COUNTERSIGN_DB: MIRROR_DB,
  COUNTERSIGN_AUTH_FILE: path.join(os.tmpdir(), `countersign-mirror-${MIRROR_PORT}-auth.json`),
  N8N_DELIVERY_WEBHOOK: `${FAKE_N8N_URL}/webhook/countersigned`,
  N8N_DELIVERY_SECRET: FAKE_N8N_SECRET,
  COUNTERSIGN_TEST_CHAT_ID: TEST_CHAT_ID,
  COUNTERSIGN_TEST_ONLY: "1", // reserved for test-chat-guard
};

/** Signs the context in as a new `role` user of the sample firm: a user and session row, then the cookie. */
export async function signInAs(context: BrowserContext, role: Role): Promise<User> {
  const user: User = { id: `e2e-${role}-${randomUUID()}`, firmId: firm.id, name: `E2E ${role}`, role, createdAt: new Date().toISOString() };
  const token = newToken();
  const db = new DatabaseSync(MIRROR_DB);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(AUTH_SCHEMA);
    db.prepare("INSERT INTO auth_users (id, firm_id, data) VALUES (?, ?, ?)").run(user.id, user.firmId, JSON.stringify(user));
    const session = { tokenHash: sha256(token), userId: user.id, firmId: user.firmId, expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString() };
    db.prepare("INSERT INTO auth_sessions (token_hash, expires_at, data) VALUES (?, ?, ?)").run(session.tokenHash, session.expiresAt, JSON.stringify(session));
  } finally {
    db.close();
  }
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: MIRROR_URL, httpOnly: true, secure: true, sameSite: "Lax" }]);
  return user;
}

/** What the fake n8n has received since the last reset, oldest first. */
export async function fakeCalls(request: APIRequestContext): Promise<Record<string, unknown>[]> {
  const res = await request.get(`${FAKE_N8N_URL}/__calls`);
  if (!res.ok()) throw new Error(`fake n8n GET /__calls: ${res.status()}`);
  return res.json();
}

/** Clears the fake n8n's recorded calls and sets its mode back to 'ok'. */
export async function resetFakeCalls(request: APIRequestContext): Promise<void> {
  const res = await request.delete(`${FAKE_N8N_URL}/__calls`);
  if (!res.ok()) throw new Error(`fake n8n DELETE /__calls: ${res.status()}`);
}

export type FakeMode = "ok" | "refuse" | "down";

/** 'refuse' answers the webhook with {deliver:false}; 'down' answers /healthz and the webhook with 503. */
export async function setFakeMode(request: APIRequestContext, mode: FakeMode): Promise<void> {
  const res = await request.post(`${FAKE_N8N_URL}/__mode`, { data: { mode } });
  if (!res.ok()) throw new Error(`fake n8n POST /__mode ${mode}: ${res.status()}`);
}

export const LARKHALL_CASE = "larkhall-deal-check";
export const SEND_BUTTON = /^Countersign and send to Maya/;

/** Opens the Larkhall case and waits for the sign-off button, so specs never act on a loading screen. */
export async function openLarkhallCase(page: Page): Promise<void> {
  await page.goto(`/cases/${LARKHALL_CASE}`);
  await expect(page.getByRole("button", { name: /^Countersign/ }).first()).toBeVisible();
}
