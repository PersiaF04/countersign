// The sent line names the team's test chat and the n8n execution (#580), with fetch stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deliver } from "./delivery";
import { firm } from "./firm";

const TEST_CHAT = "-100777";
let n = 0;
const send = (answer: object, chat = TEST_CHAT) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(answer)));
  const out = { decision_id: `d-sent-${++n}`, item: "deal", client_id: "larkhall", channel: "telegram" as const, text: "Hi", by: "Fiona", at: "" };
  return deliver(out, { hook: "https://n8n.test/webhook/countersigned", secret: "s", firm: { ...firm, clientTelegramChats: { larkhall: chat } } });
};

describe("deliver's sent reason (#580)", () => {
  beforeEach(() => vi.stubEnv("COUNTERSIGN_TEST_CHAT_ID", TEST_CHAT));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("names the test chat and the execution id", async () => {
    expect(await send({ status: "delivered", execution_id: "exec-1" })).toEqual({ state: "sent", reason: "Sent by Telegram to the team's test chat · n8n execution exec-1" });
  });

  it("gives no execution note for a malformed execution id", async () => {
    expect((await send({ status: "delivered", execution_id: "<b>bad</b>" })).reason).toBe("Sent by Telegram to the team's test chat");
  });

  it("gives no test-chat note for another chat", async () => {
    expect((await send({ status: "delivered", execution_id: "exec-2" }, "-100888")).reason).toBe("Sent by Telegram · n8n execution exec-2");
  });

  it("keeps the log-row suffix for an {error} answer", async () => {
    expect((await send({ error: "no table" })).reason).toBe("Sent by Telegram (its Deliveries log row was not written)");
  });
});
