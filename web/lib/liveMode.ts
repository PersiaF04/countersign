// Live sending modes and preflight ids shared by the #580 contracts.
type Env = Record<string, string | undefined>;

/** True when COUNTERSIGN_TEST_ONLY=1: sends may go to the team's test chat only. */
export function testOnly(env: Env): boolean {
  return env.COUNTERSIGN_TEST_ONLY === "1";
}

export const TEST_ONLY_REASON = "Not sent: test-only mode sends to the team's test chat only";
export const SIGNED_OUT_REASON = "Sign in as a reviewer to send";

export const PREFLIGHT_IDS = [
  "auth-on",
  "db-absolute",
  "webhook-set",
  "secret-set",
  "test-chat-set",
  "test-only-on",
  "no-real-client-chats",
] as const;
export type PreflightId = (typeof PREFLIGHT_IDS)[number];

/** Plain words per preflight check (no URL, secret or chat id), shown as each check's `detail`. */
export const PREFLIGHT_DETAIL: Record<PreflightId, { ok: string; fail: string }> = {
  "auth-on": { ok: "Reviewer sign-in is on", fail: "COUNTERSIGN_AUTH must be 1 so only signed-in reviewers can send" },
  "db-absolute": { ok: "COUNTERSIGN_DB is an absolute path", fail: "COUNTERSIGN_DB must be an absolute path" },
  "webhook-set": { ok: "The n8n delivery webhook is set", fail: "N8N_DELIVERY_WEBHOOK is not set" },
  "secret-set": { ok: "The n8n delivery secret is set", fail: "N8N_DELIVERY_SECRET is not set" },
  "test-chat-set": { ok: "The team's test chat is set", fail: "COUNTERSIGN_TEST_CHAT_ID is not set" },
  "test-only-on": { ok: "Test-only mode is on", fail: "COUNTERSIGN_TEST_ONLY must be 1 so sends go to the team's test chat only" },
  "no-real-client-chats": { ok: "Every client chat in firm.json is the team's test chat", fail: "firm.json has a client chat that isn't the team's test chat" },
};

export const TEST_CHAT_NOTE ="to the team's test chat";

/** An n8n execution id we are willing to echo back to reviewers. */
export const EXECUTION_ID = /^[\w-]{1,40}$/;

/** " · n8n execution <id>" for a well-formed id, otherwise "". */
export function executionNote(id: unknown): string {
  return typeof id === "string" && EXECUTION_ID.test(id) ? ` · n8n execution ${id}` : "";
}

export type PreflightReport = { ok: boolean; checks: { id: PreflightId; ok: boolean; detail: string }[] };

/** True only for the team's test chat, COUNTERSIGN_TEST_CHAT_ID (both trimmed, never empty). */
export function isTestChat(chatId: unknown, env: Env): boolean {
  const id = String(chatId).trim();
  return id !== "" && id === (env.COUNTERSIGN_TEST_CHAT_ID ?? "").trim();
}

/** "Sent by Telegram[ to the team's test chat][ · n8n execution <id>]". */
export function sentReason(executionId: unknown, testChat: boolean): string {
  return `Sent by Telegram${testChat ? " " + TEST_CHAT_NOTE : ""}${executionNote(executionId)}`;
}

/** What GET /api/delivery-status answers with auth on and no session. */
export const SIGNED_OUT_STATUS = { channel: null, ready: false, reason: SIGNED_OUT_REASON } as const;

export const PREFLIGHT_ROUTE = "/api/live-preflight";
