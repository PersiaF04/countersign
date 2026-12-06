import { describe, expect, it } from "vitest";

import { authEnabled, can } from "./types";

describe("auth contract", () => {
  it("lets owners and reviewers countersign, never a preparer", () => {
    expect(can("owner", "countersign")).toBe(true);
    expect(can("reviewer", "countersign")).toBe(true);
    expect(can("preparer", "countersign")).toBe(false);
    expect(can("preparer", "upload")).toBe(true);
    expect(can("reviewer", "invite")).toBe(false);
  });

  it("is off unless COUNTERSIGN_AUTH=1", () => {
    expect(authEnabled({})).toBe(false);
    expect(authEnabled({ COUNTERSIGN_AUTH: "true" })).toBe(false);
    expect(authEnabled({ COUNTERSIGN_AUTH: "1" })).toBe(true);
  });
});
