import { describe, expect, it } from "vitest";
import realChatJson from "./fixtures/firm-real-chat.json";
import { REPORT_ALL_OK, REPORT_ONE_FAIL } from "./fixtures/preflightReports";
import { firm, loadFirm } from "./firm";
import {
  EXECUTION_ID,
  LIVE_PANEL_ID,
  LIVE_READY,
  LIVE_SIGNED_OUT,
  SEND_TEST_TEXT,
  SENT_TO_TEST_CHAT,
  liveHeadline,
  PREFLIGHT_IDS,
  PREFLIGHT_ROUTE,
  PREFLIGHT_TITLES,
  SIGNED_OUT_REASON,
  SIGNED_OUT_STATUS,
  TEST_CHAT_NOTE,
  TEST_ONLY_REASON,
  executionNote,
  isTestChat,
  realClientChats,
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
    expect(LIVE_SIGNED_OUT).toBe("Sign in as a reviewer to see the live sending checks");
    expect(SEND_TEST_TEXT).toBe("Countersign live-sending test: please ignore");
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
  it("SENT_TO_TEST_CHAT matches a test chat send with an execution id only", () => {
    expect(sentReason("fake-3", true)).toMatch(SENT_TO_TEST_CHAT);
    expect(sentReason("fake-3", false)).not.toMatch(SENT_TO_TEST_CHAT);
    expect(sentReason(undefined, true)).not.toMatch(SENT_TO_TEST_CHAT);
  });
});

describe("realClientChats", () => {
  const env = { COUNTERSIGN_TEST_CHAT_ID: "-100777" };
  it("finds the one real chat in the real-chat fixture", () => {
    expect(realClientChats(loadFirm(realChatJson), env)).toEqual(["-1009999999999"]);
  });
  it("finds none in the sample firm, whose chat is the test chat placeholder", () => {
    expect(realClientChats(firm, env)).toEqual([]);
    expect(realClientChats(firm, {})).toEqual([]);
  });
});

describe("PREFLIGHT_TITLES", () => {
  it("has a plain-words title for every preflight id and no others", () => {
    for (const id of PREFLIGHT_IDS) expect(PREFLIGHT_TITLES[id]).toMatch(/\w/);
    expect(Object.keys(PREFLIGHT_TITLES).sort()).toEqual([...PREFLIGHT_IDS].sort());
    expect(PREFLIGHT_TITLES["auth-on"]).toBe("Sign-in is on (COUNTERSIGN_AUTH=1)");
  });
});

describe("liveHeadline", () => {
  it("says ready only when the report is ok", () => {
    expect(LIVE_PANEL_ID).toBe("live-sending");
    expect(liveHeadline(REPORT_ALL_OK)).toBe(LIVE_READY);
    expect(LIVE_READY).toBe("Live sending is ready: the team's test chat only");
  });
  it("counts the checks to fix", () => {
    expect(liveHeadline(REPORT_ONE_FAIL)).toBe("Live sending isn't ready: 1 check to fix");
    const two = { ok: false, checks: REPORT_ONE_FAIL.checks.map((c) => (c.id === "auth-on" ? { ...c, ok: false } : c)) };
    expect(liveHeadline(two)).toBe("Live sending isn't ready: 2 checks to fix");
  });
  it("has frozen fixtures covering every preflight id", () => {
    expect(REPORT_ALL_OK.checks.map((c) => c.id)).toEqual([...PREFLIGHT_IDS]);
    expect(REPORT_ALL_OK.checks.every((c) => c.ok && /\w/.test(c.detail))).toBe(true);
    expect(REPORT_ONE_FAIL.checks.filter((c) => !c.ok)).toEqual([
      { id: "db-absolute", ok: false, detail: "COUNTERSIGN_DB is not an absolute path" },
    ]);
    expect(Object.isFrozen(REPORT_ALL_OK) && Object.isFrozen(REPORT_ONE_FAIL.checks[0])).toBe(true);
  });
});
