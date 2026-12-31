// Live sending modes and preflight ids shared by the #580 contracts.
import type { Firm } from "./firm";

type Env = Record<string, string | undefined>;

/** True when COUNTERSIGN_TEST_ONLY=1: sends may go to the team's test chat only. */
export function testOnly(env: Env): boolean {
  return env.COUNTERSIGN_TEST_ONLY === "1";
}

export const TEST_ONLY_REASON = "Not sent: test-only mode sends to the team's test chat only";
export const SIGNED_OUT_REASON = "Sign in as a reviewer to send";
/** What the #live-sending panel shows when PREFLIGHT_ROUTE answers 401. */
export const LIVE_SIGNED_OUT = "Sign in as a reviewer to see the live sending checks";
/** The text web/scripts/send-test.mjs sends to the team's test chat. */
export const SEND_TEST_TEXT = "Countersign live-sending test: please ignore";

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

/** One plain-words title per preflight check. */
export const PREFLIGHT_TITLES: Record<PreflightId, string> = {
  "auth-on": "Sign-in is on (COUNTERSIGN_AUTH=1)",
  "db-absolute": "The database path is absolute (COUNTERSIGN_DB)",
  "webhook-set": "The n8n delivery webhook is set (N8N_DELIVERY_WEBHOOK)",
  "secret-set": "The n8n delivery secret is set (N8N_DELIVERY_SECRET)",
  "test-chat-set": "The team's test chat is set (COUNTERSIGN_TEST_CHAT_ID)",
  "test-only-on": "Test-only mode is on (COUNTERSIGN_TEST_ONLY=1)",
  "no-real-client-chats": "No client has a real Telegram chat",
};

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

/** sentReason(id, true) for any well-formed execution id. */
export const SENT_TO_TEST_CHAT = /^Sent by Telegram to the team's test chat · n8n execution [\w-]{1,40}$/;

/** What GET /api/delivery-status answers with auth on and no session. */
export const SIGNED_OUT_STATUS = { channel: null, ready: false, reason: SIGNED_OUT_REASON } as const;

export const PREFLIGHT_ROUTE = "/api/live-preflight";

/** Each firm.json client chat, TEST_CLIENT_CHAT_ID resolved, that is not the team's test chat. Empty ids are skipped. */
export function realClientChats(firm: Firm, env: Env): string[] {
  return Object.values(firm.clientTelegramChats ?? {})
    .map((raw) => String(raw === "TEST_CLIENT_CHAT_ID" ? (env.COUNTERSIGN_TEST_CHAT_ID ?? "") : raw).trim())
    .filter((id) => id !== "" && !isTestChat(id, env));
}

/** The id of the read-only Live sending section on /settings. */
export const LIVE_PANEL_ID = "live-sending";
export const LIVE_READY = "Live sending is ready: the team's test chat only";

/** LIVE_READY when every check passes, else "Live sending isn't ready: N check(s) to fix". */
export function liveHeadline(report: PreflightReport): string {
  if (report.ok) return LIVE_READY;
  const n = report.checks.filter((c) => !c.ok).length;
  return `Live sending isn't ready: ${n} check${n === 1 ? "" : "s"} to fix`;
}

/** The success line web/scripts/send-test.mjs prints. */
export const SEND_TEST_OK = /^Sent to the team's test chat · n8n execution [\w-]{1,40}$/;
export const SEND_TEST_REFUSED = "Not sent: COUNTERSIGN_TEST_CHAT_ID, N8N_DELIVERY_WEBHOOK and N8N_DELIVERY_SECRET must all be set";
/** The send-test script, relative to web/. */
export const SEND_TEST_SCRIPT = "scripts/send-test.mjs";

/** Plain-words detail for a passing check. Never a URL, secret or chat id. */
export const PREFLIGHT_OK_DETAILS: Record<PreflightId, string> = {
  "auth-on": "Sign-in is on",
  "db-absolute": "The database path is absolute",
  "webhook-set": "The n8n delivery webhook is set",
  "secret-set": "The n8n delivery secret is set",
  "test-chat-set": "The team's test chat is set",
  "test-only-on": "Test-only mode is on",
  "no-real-client-chats": "No client has a real Telegram chat",
};

/** Plain-words detail for a failing check. Never a URL, secret or chat id. */
export const PREFLIGHT_FAIL_DETAILS: Record<PreflightId, string> = {
  "auth-on": "COUNTERSIGN_AUTH is not 1",
  "db-absolute": "COUNTERSIGN_DB is not an absolute path",
  "webhook-set": "N8N_DELIVERY_WEBHOOK is not set",
  "secret-set": "N8N_DELIVERY_SECRET is not set",
  "test-chat-set": "COUNTERSIGN_TEST_CHAT_ID is not set",
  "test-only-on": "COUNTERSIGN_TEST_ONLY is not 1",
  "no-real-client-chats": "A client has a real Telegram chat",
};

/** ok is true only when every PREFLIGHT_IDS id is present and ok. */
export function preflightReport(checks: PreflightReport["checks"]): PreflightReport {
  const ok = PREFLIGHT_IDS.every((id) => checks.some((c) => c.id === id && c.ok));
  return { ok, checks };
}

/** Heading of the Live sending panel on /settings. */
export const LIVE_PANEL_TITLE = "Live sending";

/** Shown while the panel fetches the preflight report. */
export const PREFLIGHT_LOADING = "Checking live sending…";

/** The live sending runbook, relative to the repo root. */
export const RUNBOOK_PATH = "docs/ops/live-sending.md";

/** The mark shown beside a preflight check. */
export function checkMark(ok: boolean): "Pass" | "Fix" {
  return ok ? "Pass" : "Fix";
}
