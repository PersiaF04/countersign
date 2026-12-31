// The mirror harness (#580): a second `next start` with auth on and live sending pointed at fakeN8n.mjs.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { newToken, sha256 } from "../../lib/auth/store";
import { AUTH_SCHEMA } from "../../lib/auth/storeSqlite";
import { SESSION_COOKIE, SESSION_TTL_MS, type Role, type User } from "../../lib/auth/types";
import { firm } from "../../lib/firm";
import { LIVE_PANEL_ID, SEND_TEST_SCRIPT, type PreflightId } from "../../lib/liveMode";

// Port claim (#580 wave0-harness): 4102. 4100 is n8n/testing/runtime.mjs, 4101 the mirror app.
export const FAKE_N8N_PORT = 4102;
export const MIRROR_PORT = 4101;
export const FAKE_N8N_URL = `http://127.0.0.1:${FAKE_N8N_PORT}`;
export const MIRROR_URL = `http://127.0.0.1:${MIRROR_PORT}`;
/** Shared by the fake and the mirror only; not a real credential. */
export const FAKE_N8N_SECRET = "fake-n8n-test-only";
export const TEST_CHAT_ID = "-100777";
export const PHONE_VIEWPORT = { width: 390, height: 844 };
export const LARKHALL = "larkhall";
const WEB_DIR = path.resolve(__dirname, "../..");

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
  COUNTERSIGN_TEST_ONLY: "1", // read by test-only-guard
};

/** Adds a new `role` user of the sample firm and a live session for it to the mirror DB; returns both. */
export function seedSession(role: Role): { user: User; token: string } {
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
  return { user, token };
}

/** Signs the context in as a new `role` user of the sample firm: seedSession, then the cookie. */
export async function signInAs(context: BrowserContext, role: Role): Promise<User> {
  const { user, token } = seedSession(role);
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: MIRROR_URL, httpOnly: true, secure: true, sameSite: "Lax" }]);
  return user;
}

/** Sets the page to PHONE_VIEWPORT. */
export async function openOnPhone(page: Page): Promise<void> {
  await page.setViewportSize(PHONE_VIEWPORT);
}

/** Runs `node <SEND_TEST_SCRIPT> ...args` from web/ with mirrorEnv plus `env` (an undefined value drops that key). */
export function runSendTest(args: string[], env: Record<string, string | undefined> = {}): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const merged: Record<string, string | undefined> = { ...process.env, ...mirrorEnv, ...env };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SEND_TEST_SCRIPT, ...args], { cwd: WEB_DIR, env: merged as NodeJS.ProcessEnv });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/** What the fake n8n has received since the last reset, oldest first. */
export async function fakeCalls(request: APIRequestContext): Promise<Record<string, unknown>[]> {
  const res = await request.get(`${FAKE_N8N_URL}/__calls`);
  if (!res.ok()) throw new Error(`fake n8n GET /__calls: ${res.status()}`);
  return res.json();
}

/** Clears the fake n8n's recorded calls. */
export async function resetFakeCalls(request: APIRequestContext): Promise<void> {
  const res = await request.delete(`${FAKE_N8N_URL}/__calls`);
  if (!res.ok()) throw new Error(`fake n8n DELETE /__calls: ${res.status()}`);
}

/** Scripts the fake n8n's next webhook answer (for example a 500 or `{deliver: false}`); later calls answer as normal. */
export async function fakeRespondNext(request: APIRequestContext, status: number, body: unknown): Promise<void> {
  const res = await request.post(`${FAKE_N8N_URL}/__respond`, { data: { status, body } });
  if (!res.ok()) throw new Error(`fake n8n POST /__respond: ${res.status()}`);
}

/** Opens the desk, taps the Larkhall deal-check row and scrolls to the sign-off panel. */
export async function openLarkhallSignOff(page: Page): Promise<void> {
  await page.goto("/desk");
  await page.locator(`a.qrow[href="/cases/${LARKHALL}-deal-check"]`).first().click();
  await page.waitForURL(`**/cases/${LARKHALL}-deal-check`);
  await page.locator("#sign-off").scrollIntoViewIfNeeded();
}

/** Absolute path of the firm fixture whose client has a real (non-test) chat id. */
export const REAL_CHAT_FIRM = path.resolve(__dirname, "../../lib/fixtures/firm-real-chat.json");

/** Clicks the #sign-off "Countersign and send to …" button and returns the sign-off result line. */
export async function countersignAndSend(page: Page): Promise<Locator> {
  const panel = page.locator("#sign-off");
  await panel.getByRole("button", { name: /^Countersign and send to/ }).first().click();
  // Once sendable there is no gate or delivery-reason line, so the last caption line is the result.
  return panel.locator("p.mt-2").last();
}

/** GETs a mirror path with the page's cookies (secure ones included over http) and returns {status, body}. */
export async function getJsonAs(page: Page, urlPath: string): Promise<{ status: number; body: unknown }> {
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const res = await page.request.get(`${MIRROR_URL}${urlPath}`, { headers: cookie ? { cookie } : {} });
  const text = await res.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* not JSON: keep the text */ }
  return { status: res.status(), body };
}

/** On the open Larkhall sign-off: appends " ref <uniqueRef()>" to the draft, re-checks it, waits until it can be sent again and returns the signed text. */
export async function makeDraftUnique(page: Page): Promise<string> {
  const panel = page.locator("#sign-off");
  const send = panel.getByRole("button", { name: /^Countersign and send to/ }).first();
  await expect(send).toBeEnabled({ timeout: 30_000 }); // the first draft is done and checks out
  const draft = panel.getByRole("textbox", { name: /^Draft reply to / });
  await draft.fill(`${await draft.inputValue()} ref ${uniqueRef()}`);
  await panel.getByRole("button", { name: "Re-check my edit" }).click();
  await expect(send).toBeEnabled({ timeout: 30_000 });
  return draft.inputValue();
}

/** The sign-off result line once a send succeeded (see sentReason in lib/liveMode.ts). */
export const SENT_LINE = /^Sent by Telegram/;

/** Signs the context out of the mirror by clearing its cookies. */
export async function signOut(context: BrowserContext): Promise<void> {
  await context.clearCookies();
}

/** GET /api/delivery-status for `client` with the page's session. */
export async function deliveryStatusAs(page: Page, client: string): Promise<{ status: number; body: unknown }> {
  return getJsonAs(page, `/api/delivery-status?client=${client}`);
}

/** Asserts the fake n8n got exactly one call since the last reset and returns it. */
export async function onlyFakeCall(request: APIRequestContext): Promise<Record<string, unknown>> {
  const calls = await fakeCalls(request);
  expect(calls, "fake n8n calls since the last reset").toHaveLength(1);
  return calls[0];
}

/** Asserts the only fake n8n call since the last reset went, authed, to the team's test chat and returns it. */
export async function expectSentToTestChat(request: APIRequestContext): Promise<Record<string, unknown>> {
  const call = await onlyFakeCall(request);
  expect(call.chat_id, "fake n8n call chat_id").toBe(TEST_CHAT_ID);
  expect(call.authed, "fake n8n call authed").toBe(true);
  return call;
}

/** Goes to /settings and returns the read-only `#live-sending` section. */
export async function openLiveSending(page: Page): Promise<Locator> {
  await page.goto("/settings");
  return page.locator(`#${LIVE_PANEL_ID}`);
}

/** The `[data-check="<id>"]` row of the Live sending panel. */
export function checkRow(panel: Locator, id: PreflightId): Locator {
  return panel.locator(`[data-check="${id}"]`);
}

/** Asserts the page does not scroll sideways at PHONE_VIEWPORT width. */
export async function expectNoSideScroll(page: Page): Promise<void> {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(PHONE_VIEWPORT.width);
}
