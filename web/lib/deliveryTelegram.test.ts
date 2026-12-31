// @vitest-environment node
// #580: a confirmed Telegram send names the team's test chat and shows n8n's execution id only when it is well formed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decisionId, deliver, type Outgoing } from "./delivery";
import { firm as sample, type Firm } from "./firm";
import { BAD_EXEC_ID, DELIVERED, DELIVERED_NO_EXEC } from "./fixtures/n8nAnswers";

const HOOK = "https://n8n.test/webhook/countersigned";
const FIRM: Firm = { ...sample, channels: ["telegram"], clientChannels: { acme: "telegram" }, clientTelegramChats: { acme: "TEST_CLIENT_CHAT_ID" } };
const out = (text: string): Outgoing => ({
  decision_id: decisionId("case:acme-tax", "acme", text), item: "case:acme-tax", client_id: "acme", channel: "telegram", text, by: "Fiona", at: "2026-12-30T10:00:00Z",
});
const send = async (answer: unknown, text: string, firm: Firm = FIRM) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(answer)));
  return deliver(out(text), { hook: HOOK, secret: "s3cret", firm });
};

beforeEach(() => {
  (globalThis as { __deliveryClaims?: Map<string, string> }).__deliveryClaims?.clear();
  vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", "-100777");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("deliver by Telegram (#580)", () => {
  it("shows a well-formed execution id", async () => {
    expect(await send(DELIVERED, "a")).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat · n8n execution fake-1" });
  });

  it("shows no execution id when n8n gives none", async () => {
    expect(await send(DELIVERED_NO_EXEC, "b")).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat" });
  });

  it("never echoes a malformed execution id", async () => {
    const d = await send(BAD_EXEC_ID, "c");
    expect(d).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat" });
    expect(d.reason).not.toContain("<b>");
  });

  it("does not name the test chat for another chat", async () => {
    vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", "-100888");
    const other: Firm = { ...FIRM, clientTelegramChats: { acme: "-100777" } };
    expect(await send(DELIVERED, "d", other)).toEqual({ state: "sent", reason: "Sent by Telegram · n8n execution fake-1" });
  });
});
