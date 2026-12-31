import { describe, expect, it } from "vitest";
import { LIVE_PANEL_TITLE, PREFLIGHT_LOADING, RUNBOOK_PATH, checkMark } from "./liveMode";

describe("liveMode wave 5", () => {
  it("names the panel, loading line and runbook", () => {
    expect(LIVE_PANEL_TITLE).toBe("Live sending");
    expect(PREFLIGHT_LOADING).toBe("Checking live sending…");
    expect(RUNBOOK_PATH).toBe("docs/ops/live-sending.md");
  });

  it("checkMark says Pass for ok and Fix otherwise", () => {
    expect(checkMark(true)).toBe("Pass");
    expect(checkMark(false)).toBe("Fix");
  });
});
