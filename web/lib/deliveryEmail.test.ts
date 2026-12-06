// @vitest-environment node
// #228: a countersigned reply by SMTP, with a fake transport (never a real mail server).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decisionId, deliver, deliveryStatus, type Outgoing } from "./delivery";
import { firm as sample, type Firm } from "./firm";
import { mailError, type Mail } from "./mail";

const FIRM: Firm = { ...sample, channels: ["email"], clientChannels: { acme: "email" }, clientEmails: { acme: "jo@acme.test" } };
const SMTP = "smtps://user:hunter2@mail.firm.test:465";
const out = (text = "Your tax pot is fine."): Outgoing => ({
  decision_id: decisionId("case:acme-tax", "acme", text), item: "case:acme-tax", client_id: "acme", channel: "email", text, by: "Fiona", at: "2026-12-06T10:00:00Z",
});
function fake(fail?: Error & { code?: string }) {
  const sent: Mail[] = [];
  return { sent, transport: { sendMail: vi.fn(async (m: Mail) => { if (fail) throw fail; sent.push(m); return {}; }) } };
}
const err = (code: string) => Object.assign(new Error(`Invalid login: 535 for ${SMTP}`), { code });

beforeEach(() => {
  (globalThis as { __deliveryClaims?: Map<string, string> }).__deliveryClaims?.clear();
  vi.stubEnv("COUNTERSIGN_SMTP_URL", SMTP);
  vi.stubEnv("COUNTERSIGN_MAIL_FROM", "Your Firm <desk@firm.test>");
});
afterEach(() => vi.unstubAllEnvs());

describe("deliveryStatus for an email client", () => {
  it("stays unavailable, as before, without SMTP env", async () => {
    vi.stubEnv("COUNTERSIGN_SMTP_URL", "");
    expect(await deliveryStatus("acme", "Jo", { firm: FIRM })).toEqual({ channel: "email", ready: false, reason: "Sending to Jo by email isn't available yet" });
  });

  it("reads the configured firm (COUNTERSIGN_FIRM), not the sample, and stays off for a sender that isn't an address", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firm-"));
    fs.writeFileSync(path.join(dir, "firm.json"), JSON.stringify(FIRM));
    vi.stubEnv("COUNTERSIGN_FIRM", path.join(dir, "firm.json")); // absolute, so the repo-root resolve keeps it
    try {
      expect((await deliveryStatus("acme", "Jo")).ready).toBe(true);
      const tg = { ...FIRM, sample: false, channels: ["telegram"], clientChannels: { acme: "telegram" } };
      fs.writeFileSync(path.join(dir, "firm.json"), JSON.stringify(tg)); // a real firm's Telegram would reach the test chat
      expect((await deliveryStatus("acme", "Jo", { hook: "https://n8n.test/webhook/x" })).reason).toBe("Sending to Jo by Telegram isn't available for this firm yet");
      fs.writeFileSync(path.join(dir, "firm.json"), JSON.stringify(FIRM));
      vi.stubEnv("COUNTERSIGN_MAIL_FROM", "not an address");
      expect((await deliveryStatus("acme", "Jo")).ready).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("needs the client's address, then is ready without n8n", async () => {
    expect((await deliveryStatus("acme", "Jo", { firm: { ...FIRM, clientEmails: {} }, hook: undefined })).reason).toBe("Sending isn't set up for Jo yet: no email address");
    expect(await deliveryStatus("acme", "Jo", { firm: FIRM, hook: undefined })).toEqual({ channel: "email", ready: true, reason: "Ready to send to Jo by email" });
  });
});

describe("deliver by email", () => {
  it("sends the approved text from the firm's mailbox, with the decision id as Message-ID", async () => {
    const { sent, transport } = fake();
    expect(await deliver(out(), { firm: FIRM, transport })).toEqual({ state: "sent", reason: "Sent by email" });
    expect(sent).toEqual([{ from: "Your Firm <desk@firm.test>", to: "jo@acme.test", subject: `Reply from ${FIRM.name}`,
      text: "Your tax pot is fine.", messageId: `<${out().decision_id}@firm.test>` }]);
  });

  it("sends once per decision: a second approve of the same reply is not_sent", async () => {
    const { sent, transport } = fake();
    await deliver(out(), { firm: FIRM, transport });
    expect(await deliver(out(), { firm: FIRM, transport })).toEqual({ state: "not_sent", reason: "Not sent again: this reply was already sent" });
    expect(sent).toHaveLength(1);
  });

  it("is failed with a code and no secret; a refused send may be retried, an unconfirmed one may not", async () => {
    const refused = await deliver(out(), { firm: FIRM, transport: fake(err("EAUTH")).transport });
    expect(refused).toEqual({ state: "failed", reason: "Not sent: the mail server refused it (EAUTH)" });
    expect(JSON.stringify(refused)).not.toContain("hunter2");
    const rejected = await deliver(out(), { firm: FIRM, transport: fake(Object.assign(err("EMESSAGE"), { responseCode: 451 })).transport });
    expect(rejected.reason).toBe("Not sent: the mail server refused it (EMESSAGE)");
    const unsure = await deliver(out(), { firm: FIRM, transport: fake(err("ECONNECTION")).transport });
    expect(unsure.state).toBe("failed");
    expect(unsure.reason).toContain("check the client's mailbox");
    const { sent, transport } = fake();
    expect((await deliver(out(), { firm: FIRM, transport })).state).toBe("not_sent");
    expect(sent).toHaveLength(0);
  });

  it("does nothing without SMTP env or without the client's address", async () => {
    const { transport } = fake();
    expect((await deliver(out(), { firm: { ...FIRM, clientEmails: {} }, transport })).state).toBe("not_sent");
    vi.stubEnv("COUNTERSIGN_MAIL_FROM", "");
    expect((await deliver(out(), { firm: FIRM, transport })).state).toBe("not_sent");
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it("reads only a string code from an error", () => {
    expect(mailError(new Error("x"))).toEqual({ code: "EUNKNOWN", nothingSent: false });
    expect(mailError(err("ECONNECTION"))).toEqual({ code: "ECONNECTION", nothingSent: false });
    expect(mailError(err("EAUTH"))).toEqual({ code: "EAUTH", nothingSent: true });
  });
});
