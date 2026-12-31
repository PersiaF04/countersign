// @vitest-environment node
// #580: the Telegram sent line names the team's test chat and the n8n execution, with a stubbed fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decisionId, deliver, type Outgoing } from "./delivery";
import { firm as sample, type Firm } from "./firm";
import { BAD_EXEC_ID, DELIVERED, DELIVERED_NO_EXEC, LOG_FAILED } from "./fixtures/n8nAnswers";

const TEST_CHAT = "-100777";
const FIRM: Firm = { ...sample, channels: ["telegram"], clientChannels: { larkhall: "telegram" }, clientTelegramChats: { larkhall: "TEST_CLIENT_CHAT_ID" } };
const REAL: Firm = { ...FIRM, clientTelegramChats: { larkhall: "-1009999999999" } };
let n = 0;
const out = (): Outgoing => {
  const text = `Your tax pot is fine. ${++n}`;
  return { decision_id: decisionId("case:larkhall-deal-check", "larkhall", text), item: "case:larkhall-deal-check", client_id: "larkhall", channel: "telegram", text, by: "Fiona", at: "2026-12-30T10:00:00Z" };
};
const send = (answer: object, firm = FIRM) => {
  const fetch = vi.fn(async () => Response.json(answer));
  vi.stubGlobal("fetch", fetch);
  return deliver(out(), { hook: "https://n8n.test/webhook/countersigned", secret: "s3cret", firm }).then((d) => ({ d, fetch }));
};

beforeEach(() => vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", TEST_CHAT));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("deliver to Telegram (#580)", () => {
  it("names the test chat and the n8n execution", async () => {
    const { d, fetch } = await send(DELIVERED);
    expect(d).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat · n8n execution fake-1" });
    expect(JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body)).chat_id).toBe(TEST_CHAT);
  });

  it("gives no execution note without an execution id", async () => {
    expect((await send(DELIVERED_NO_EXEC)).d.reason).toBe("Sent by Telegram to the team's test chat");
  });

  it("never echoes a malformed execution id", async () => {
    const { d } = await send(BAD_EXEC_ID);
    expect(d.reason).toBe("Sent by Telegram to the team's test chat");
    expect(d.reason).not.toContain("<b>");
  });

  it("gives no test-chat note for a client's own chat", async () => {
    expect((await send(DELIVERED, REAL)).d.reason).toBe("Sent by Telegram · n8n execution fake-1");
  });

  it("keeps the log-row suffix for an {error} answer", async () => {
    expect((await send(LOG_FAILED)).d).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat (its Deliveries log row was not written)" });
  });
});
