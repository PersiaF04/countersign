// A complete, good live-sending env for the #580 unit tests (preflight, test-chat guard). Not real credentials.
export type LiveEnv = Record<string, string | undefined>;

export const LIVE_ENV_OK: Readonly<Record<string, string>> = Object.freeze({
  COUNTERSIGN_AUTH: "1",
  COUNTERSIGN_DB: "/tmp/countersign-live-test.db",
  N8N_DELIVERY_WEBHOOK: "http://127.0.0.1:4102/webhook/countersigned",
  N8N_DELIVERY_SECRET: "fake-n8n-test-only",
  COUNTERSIGN_TEST_CHAT_ID: "-100777",
  COUNTERSIGN_TEST_ONLY: "1",
});

/** LIVE_ENV_OK with `overrides` merged in; an override of undefined deletes that key. */
export function liveEnv(overrides: LiveEnv = {}): LiveEnv {
  const env: LiveEnv = { ...LIVE_ENV_OK };
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return env;
}
