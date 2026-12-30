// Frozen preflight reports (#580) shared by the Live sending panel tests.
import { PREFLIGHT_IDS, type PreflightId, type PreflightReport } from "../liveMode";

const OK_DETAILS: Record<PreflightId, string> = {
  "auth-on": "Sign-in is on",
  "db-absolute": "The database path is absolute",
  "webhook-set": "The n8n delivery webhook is set",
  "secret-set": "The n8n delivery secret is set",
  "test-chat-set": "The team's test chat is set",
  "test-only-on": "Test-only mode is on",
  "no-real-client-chats": "No client has a real Telegram chat",
};

function freeze(report: PreflightReport): PreflightReport {
  report.checks.forEach((c) => Object.freeze(c));
  Object.freeze(report.checks);
  return Object.freeze(report);
}

/** Every PREFLIGHT_IDS check passes. */
export const REPORT_ALL_OK: PreflightReport = freeze({
  ok: true,
  checks: PREFLIGHT_IDS.map((id) => ({ id, ok: true, detail: OK_DETAILS[id] })),
});

/** Only db-absolute fails. */
export const REPORT_ONE_FAIL: PreflightReport = freeze({
  ok: false,
  checks: REPORT_ALL_OK.checks.map((c) =>
    c.id === "db-absolute" ? { id: c.id, ok: false, detail: "COUNTERSIGN_DB is not an absolute path" } : { ...c },
  ),
});
