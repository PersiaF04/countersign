import { describe, expect, it } from "vitest";
import { EXECUTION_ID, PREFLIGHT_IDS, SIGNED_OUT_REASON, TEST_CHAT_NOTE, TEST_ONLY_REASON, executionNote, testOnly } from "./liveMode";

describe("executionNote", () => {
  it("names a well-formed n8n execution id", () => {
    expect(executionNote("4521")).toBe(" · n8n execution 4521");
    expect(executionNote("a_b-9")).toBe(" · n8n execution a_b-9");
    expect(executionNote("x".repeat(40))).toBe(` · n8n execution ${"x".repeat(40)}`);
  });
  it("is empty for anything else", () => {
    for (const id of [undefined, null, 4521, "", "x".repeat(41), "a b", "<b>", "1\n2", {}]) expect(executionNote(id)).toBe("");
    expect(EXECUTION_ID.test("ok-1")).toBe(true);
  });
  it("keeps the test chat note", () => {
    expect(TEST_CHAT_NOTE).toBe("to the team's test chat");
  });
});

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
