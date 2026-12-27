import { describe, expect, it } from "vitest";
import { PREFLIGHT_IDS, SIGNED_OUT_REASON, TEST_ONLY_REASON, testOnly } from "./liveMode";

describe("testOnly", () => {
  it("is true only when COUNTERSIGN_TEST_ONLY is exactly 1", () => {
    expect(testOnly({ COUNTERSIGN_TEST_ONLY: "1" })).toBe(true);
    for (const v of [undefined, "", "0", "true", " 1"]) expect(testOnly({ COUNTERSIGN_TEST_ONLY: v })).toBe(false);
    expect(testOnly({})).toBe(false);
  });
});

describe("live mode constants", () => {
  it("keeps the reasons shown to reviewers", () => {
    expect(TEST_ONLY_REASON).toBe("Not sent: test-only mode sends to the team's test chat only");
    expect(SIGNED_OUT_REASON).toBe("Sign in as a reviewer to send");
  });
  it("lists the seven preflight ids once each, in order", () => {
    expect(PREFLIGHT_IDS).toEqual(["auth-on", "db-absolute", "webhook-set", "secret-set", "test-chat-set", "test-only-on", "no-real-client-chats"]);
    expect(new Set(PREFLIGHT_IDS).size).toBe(PREFLIGHT_IDS.length);
  });
});
