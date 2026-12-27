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
