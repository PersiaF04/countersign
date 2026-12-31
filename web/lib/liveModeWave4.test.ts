import { describe, expect, it } from "vitest";
import { REPORT_ALL_OK, REPORT_ONE_FAIL } from "./fixtures/preflightReports";
import { PREFLIGHT_FAIL_DETAILS, PREFLIGHT_IDS, PREFLIGHT_OK_DETAILS, preflightReport } from "./liveMode";

const LEAK = /https?:|-?\d{5,}|secret=/;

describe("preflight details", () => {
  it("both maps cover every id and leak nothing", () => {
    for (const map of [PREFLIGHT_OK_DETAILS, PREFLIGHT_FAIL_DETAILS]) {
      expect(Object.keys(map).sort()).toEqual([...PREFLIGHT_IDS].sort());
      for (const detail of Object.values(map)) {
        expect(detail.trim()).not.toBe("");
        expect(detail).not.toMatch(LEAK);
      }
    }
    expect(PREFLIGHT_FAIL_DETAILS["db-absolute"]).toBe("COUNTERSIGN_DB is not an absolute path");
  });
});

describe("preflightReport", () => {
  it("is ok when every check is present and ok", () => {
    expect(preflightReport([...REPORT_ALL_OK.checks])).toEqual(REPORT_ALL_OK);
  });

  it("is not ok when one check fails", () => {
    expect(preflightReport([...REPORT_ONE_FAIL.checks])).toEqual(REPORT_ONE_FAIL);
  });

  it("is not ok when an id is missing", () => {
    const checks = REPORT_ALL_OK.checks.filter((c) => c.id !== "secret-set");
    expect(preflightReport(checks).ok).toBe(false);
    expect(preflightReport([]).ok).toBe(false);
  });
});
