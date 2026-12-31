// Frozen preflight reports (#580) shared by the Live sending panel tests.
import { PREFLIGHT_FAIL_DETAILS, PREFLIGHT_IDS, PREFLIGHT_OK_DETAILS, type PreflightReport } from "../liveMode";

function freeze(report: PreflightReport): PreflightReport {
  report.checks.forEach((c) => Object.freeze(c));
  Object.freeze(report.checks);
  return Object.freeze(report);
}

/** Every PREFLIGHT_IDS check passes. */
export const REPORT_ALL_OK: PreflightReport = freeze({
  ok: true,
  checks: PREFLIGHT_IDS.map((id) => ({ id, ok: true, detail: PREFLIGHT_OK_DETAILS[id] })),
});

/** Only db-absolute fails. */
export const REPORT_ONE_FAIL: PreflightReport = freeze({
  ok: false,
  checks: REPORT_ALL_OK.checks.map((c) =>
    c.id === "db-absolute" ? { id: c.id, ok: false, detail: PREFLIGHT_FAIL_DETAILS[c.id] } : { ...c },
  ),
});
