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

export const TEST_CHAT_NOTE = "to the team's test chat";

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
