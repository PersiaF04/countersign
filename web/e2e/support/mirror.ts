// The mirror harness (#580): a second `next start` with auth on and live sending pointed at fakeN8n.mjs.
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { expect } from "@playwright/test";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";

import { newToken, sha256 } from "../../lib/auth/store";
import { AUTH_SCHEMA } from "../../lib/auth/storeSqlite";
import { SESSION_COOKIE, SESSION_TTL_MS, type Role, type User } from "../../lib/auth/types";
import { firm } from "../../lib/firm";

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
  // secure: false, since Chromium rejects a secure cookie for the http mirror URL ("Invalid cookie fields").
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: MIRROR_URL, httpOnly: true, secure: false, sameSite: "Lax" }]);
  return user;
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

/** The sign-off result line after a send to the test chat through the fake n8n. */
export const SENT_TO_TEST_CHAT = /^Sent by Telegram to the team's test chat · n8n execution fake-\d+$/;

/** The fake n8n calls for the team's test chat that carried the right secret. */
export async function testChatCalls(request: APIRequestContext): Promise<Record<string, unknown>[]> {
  return (await fakeCalls(request)).filter((c) => c.chat_id === TEST_CHAT_ID && c.authed === true);
}

/**
 * Appends ` (ref <uniqueRef()>)` to the #sign-off reply so this spec's send gets its own decision id (the id hashes the
 * text, and the mirror keeps one send per decision id per process). An edited reply sends only once re-checked
 * (text must equal the checked draft), so this drafts the reply if needed, edits it, presses "Re-check my edit" and
 * then checks the "Countersign and send to …" button is enabled. The ref has no £ and no date, so the check passes.
 */
export async function withFreshRef(page: Page): Promise<string> {
  const panel = page.locator("#sign-off");
  const draftButton = panel.getByRole("button", { name: "Draft reply", exact: true });
  if (await draftButton.isVisible()) await draftButton.click();
  const box = panel.getByRole("textbox", { name: /^Draft reply to/ });
  await expect(box).toBeEditable({ timeout: 30_000 }); // read-only while the draft types on
  const ref = uniqueRef();
  await box.fill(`${await box.inputValue()} (ref ${ref})`);
  await panel.getByRole("button", { name: "Re-check my edit" }).click();
  await expect(panel.getByText("Every £ and date checked against computed figures.")).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Countersign and send to/ }).first()).toBeEnabled();
  return ref;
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
