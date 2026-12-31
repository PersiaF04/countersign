// @vitest-environment node
// #580: a confirmed Telegram send says where it went (the team's test chat) and which n8n execution took it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decisionId, deliver, type Outgoing } from "./delivery";
import { firm as sample, type Firm } from "./firm";
import { BAD_EXEC_ID, DELIVERED, DELIVERED_NO_EXEC, LOG_FAILED } from "./fixtures/n8nAnswers";

const TEST_CHAT = "-100777";
const REAL: Firm = { ...sample, clientTelegramChats: { larkhall: "-1009999999999" } };
const out = (text = "Your figures are checked."): Outgoing => ({
  decision_id: decisionId("deal", "larkhall", text), item: "deal", client_id: "larkhall", channel: "telegram", text, by: "Fiona", at: "2026-12-29T10:00:00Z",
});
const answer = (body: unknown) => {
  const sends: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => (sends.push(init), Response.json(body))));
  return sends;
};
const opts = (firm: Firm = sample) => ({ hook: "https://n8n.test/webhook/countersigned", secret: "s3cret", firm });

beforeEach(() => {
  (globalThis as { __deliveryClaims?: Map<string, string> }).__deliveryClaims?.clear();
  vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", TEST_CHAT);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("deliver on a live Telegram send (#580)", () => {
  it("names the team's test chat and the n8n execution", async () => {
    const sends = answer(DELIVERED);
    expect(await deliver(out(), opts())).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat · n8n execution fake-1" });
    expect(JSON.parse(String(sends[0].body)).chat_id).toBe(TEST_CHAT);
  });

  it("drops a missing or malformed execution id", async () => {
    answer(BAD_EXEC_ID);
    expect((await deliver(out("a"), opts())).reason).toBe("Sent by Telegram to the team's test chat");
    answer(DELIVERED_NO_EXEC);
    expect((await deliver(out("b"), opts())).reason).toBe("Sent by Telegram to the team's test chat");
  });

  it("gives a non-test chat no test-chat note", async () => {
    answer(DELIVERED);
    expect(await deliver(out(), opts(REAL))).toEqual({ state: "sent", reason: "Sent by Telegram · n8n execution fake-1" });
  });

  it("keeps the log-row suffix for an {error} answer", async () => {
    answer(LOG_FAILED);
    expect(await deliver(out(), opts())).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat (its Deliveries log row was not written)" });
  });
});
