import { describe, expect, it } from "vitest";
import {
  EXECUTION_ID,
  PREFLIGHT_DETAIL,
  PREFLIGHT_IDS,
  PREFLIGHT_ROUTE,
  SIGNED_OUT_REASON,
  SIGNED_OUT_STATUS,
  TEST_CHAT_NOTE,
  TEST_ONLY_REASON,
  executionNote,
  isTestChat,
  sentReason,
  testOnly,
} from "./liveMode";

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
  it("keeps the signed-out status and the preflight route", () => {
    expect(SIGNED_OUT_STATUS).toEqual({ channel: null, ready: false, reason: "Sign in as a reviewer to send" });
    expect(PREFLIGHT_ROUTE).toBe("/api/live-preflight");
  });
});

describe("isTestChat", () => {
  const env = { COUNTERSIGN_TEST_CHAT_ID: " -1001 " };
  it("matches the test chat id, trimmed, as string or number", () => {
    for (const id of ["-1001", " -1001\n", -1001]) expect(isTestChat(id, env)).toBe(true);
  });
  it("is false for other chats, empty ids or no test chat set", () => {
    for (const id of ["-1002", "", "  ", null, undefined]) expect(isTestChat(id, env)).toBe(false);
    expect(isTestChat("", { COUNTERSIGN_TEST_CHAT_ID: "" })).toBe(false);
    expect(isTestChat(" ", { COUNTERSIGN_TEST_CHAT_ID: "  " })).toBe(false);
    expect(isTestChat("-1001", {})).toBe(false);
  });
});

describe("sentReason", () => {
  it("names the test chat and a well-formed execution", () => {
    expect(sentReason("42", true)).toBe("Sent by Telegram to the team's test chat · n8n execution 42");
    expect(sentReason("42", false)).toBe("Sent by Telegram · n8n execution 42");
    expect(sentReason(undefined, true)).toBe("Sent by Telegram to the team's test chat");
    expect(sentReason("<b>", false)).toBe("Sent by Telegram");
  });
});

describe("PREFLIGHT_DETAIL", () => {
  it("has plain ok and fail words for every preflight id, with no URL, secret or chat id", () => {
    expect(Object.keys(PREFLIGHT_DETAIL).sort()).toEqual([...PREFLIGHT_IDS].sort());
    for (const id of PREFLIGHT_IDS) {
      for (const words of [PREFLIGHT_DETAIL[id].ok, PREFLIGHT_DETAIL[id].fail]) {
        expect(words.trim()).not.toBe("");
        expect(words).not.toMatch(/http|\d{5,}|secret=/i);
      }
    }
    expect(PREFLIGHT_DETAIL["db-absolute"].fail).toBe("COUNTERSIGN_DB must be an absolute path");
    expect(PREFLIGHT_DETAIL["no-real-client-chats"].fail).toBe("firm.json has a client chat that isn't the team's test chat");
  });
});
