// Can a countersigned reply actually reach this client? (#276) The sign-off button promises a send only when
// the client has a channel, the delivery webhook is set and n8n answers its health check. N8N_DECISION_WEBHOOK
// is not enough: it points at the decision log, which stores the decision and sends nothing.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { loadedFirm } from "./engineOutput";
import { firm, loadFirm, type DeliveryChannel, type Firm } from "./firm";
import { isTestChat, sentReason } from "./liveMode";
import { mailError, mailFrom, smtpTransport, type MailTransport } from "./mail";

export type DeliveryStatus = { channel: DeliveryChannel | null; ready: boolean; reason: string };

/** Channels the delivery workflow (n8n/countersigned-to-client.json) sends on today. */
const SENDS_ON: DeliveryChannel[] = ["telegram"];
const LABEL: Record<DeliveryChannel, string> = { telegram: "Telegram", whatsapp: "WhatsApp", email: "email" };
const TTL_MS = 60_000;
const TIMEOUT_MS = 1_500;

let health: { origin: string; ok: boolean; at: number } | undefined;
/** Test hook: forget the cached health check. */
export const resetHealthCache = () => { health = undefined; };

// n8n serves /healthz at the instance root; the webhook URL tells us where that is. Cached for 60s per origin.
async function reachable(hook: string, now: number): Promise<boolean> {
  let origin: string;
  try { origin = new URL(hook).origin; } catch { return false; }
  if (health && health.origin === origin && now - health.at < TTL_MS) return health.ok;
  let ok = false;
  try {
    const res = await fetch(`${origin}/healthz`, { method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    ok = res.ok;
  } catch {
    ok = false;
  }
  health = { origin, ok, at: now };
  return ok;
}

/** The firm deliveries use: COUNTERSIGN_FIRM's firm.json (relative to the repo root, as the engine reads it), else the
 *  bundled sample, which is never read from disk (a deploy may not ship samples/). */
export function deliveryFirm(): Firm {
  if (loadedFirm(false).sample) return firm;
  return loadFirm(JSON.parse(readFileSync(path.resolve(process.cwd(), "..", process.env.COUNTERSIGN_FIRM ?? ""), "utf8")));
}

// A client's own Telegram chat (#570): firm.json clientTelegramChats, a numeric chat id or an @channel. The sample uses
// the TEST_CLIENT_CHAT_ID placeholder, which reads COUNTERSIGN_TEST_CHAT_ID (the team's test chat); anything else is no chat.
const TEST_CHAT = "TEST_CLIENT_CHAT_ID";
const CHAT_ID = /^(?:-?\d+|@[A-Za-z]\w{3,})$/;
export function telegramChat(f: Firm, clientId: string): string | undefined {
  const raw = f.clientTelegramChats?.[clientId];
  const id = String((raw === TEST_CHAT ? process.env.COUNTERSIGN_TEST_CHAT_ID : raw) ?? "").trim();
  return CHAT_ID.test(id) ? id : undefined;
}

/** `who` is the name the reason uses, e.g. the client contact's first name. No URL or secret goes in the result. */
export async function deliveryStatus(clientId: string, who: string, opts: { firm?: Firm; hook?: string; now?: number } = {}): Promise<DeliveryStatus> {
  const f = opts.firm ?? deliveryFirm();
  const channel = f.clientChannels?.[clientId] ?? null;
  if (!channel) return { channel: null, ready: false, reason: `Sending isn't set up for ${who} yet: no channel` };
  if (!f.channels.includes(channel)) return { channel, ready: false, reason: `Sending isn't set up for ${who} yet: the firm hasn't connected ${LABEL[channel]}` };
  if (channel === "email" && mailFrom()) { // SMTP sends directly (#228); without it, email stays unavailable as before
    if (!f.clientEmails?.[clientId]) return { channel, ready: false, reason: `Sending isn't set up for ${who} yet: no email address` };
    return { channel, ready: true, reason: `Ready to send to ${who} by email` };
  }
  if (channel === "telegram" && !telegramChat(f, clientId)) return { channel, ready: false, reason: `Sending isn't set up for ${who} yet: no Telegram chat` };
  if (!SENDS_ON.includes(channel)) return { channel, ready: false, reason: `Sending to ${who} by ${LABEL[channel]} isn't available yet` };
  const hook = "hook" in opts ? opts.hook : process.env.N8N_DELIVERY_WEBHOOK;
  if (!hook) return { channel, ready: false, reason: "Sending isn't set up yet: the delivery service isn't connected" };
  if (!(await reachable(hook, opts.now ?? Date.now()))) return { channel, ready: false, reason: "The delivery service isn't reachable" };
  return { channel, ready: true, reason: `Ready to send to ${who} by ${LABEL[channel]}` };
}

// Sending a countersigned reply (#412). Only /api/decisions calls this, for an approve whose text passed the
// figure re-check and only when deliveryStatus says ready. One send per decision id; never retried silently.
export type Delivery = { state: "sent" | "not_sent" | "failed"; reason: string };
export type Outgoing = { decision_id: string; item: string; case_id?: string; client_id: string; channel: DeliveryChannel; text: string; by: string; at: string };

const SEND_TIMEOUT_MS = 8_000;
/** With sign-in off anyone can post a decision, so nothing is sent (#412, #443). */
export const SIGN_IN_TO_SEND = "Sending needs a signed-in reviewer, and sign-in is off here";
// Decision ids already claimed for a send in this server process ("pending" until n8n answers).
const claims: Map<string, "pending" | "sent"> = ((globalThis as { __deliveryClaims?: Map<string, "pending" | "sent"> }).__deliveryClaims ??= new Map());

/** The same item, client and signed text is the same decision: a double click or a replayed POST gets the same id. */
export function decisionId(item: string, clientId: string, text: string): string {
  return `d-${createHash("sha256").update(JSON.stringify(["countersign-delivery-v1", item, clientId, text])).digest("hex").slice(0, 24)}`;
}

type DeliverOpts = { hook?: string; secret?: string; header?: string; firm?: Firm; transport?: MailTransport };

// An email reply goes out over SMTP with the same one-send-per-decision claim; its Message-ID is the decision id,
// so even a resend after a restart threads as the same message in the client's mailbox.
async function deliverEmail(out: Outgoing, opts: DeliverOpts): Promise<Delivery> {
  const sender = mailFrom(), f = opts.firm ?? deliveryFirm(), to = f.clientEmails?.[out.client_id];
  if (!sender) return { state: "not_sent", reason: "Not sent: email sending isn't set up" };
  if (!to) return { state: "not_sent", reason: "Not sent: the client has no email address" };
  const prior = claims.get(out.decision_id);
  if (prior) return { state: "not_sent", reason: prior === "sent" ? "Not sent again: this reply was already sent" : "Not sent again: an earlier send of this reply is in flight or unconfirmed" };
  claims.set(out.decision_id, "pending");
  try {
    await (opts.transport ?? smtpTransport()).sendMail({ from: sender.from, to, subject: `Reply from ${f.name}`, text: out.text, messageId: `<${out.decision_id}@${sender.domain}>` });
    claims.set(out.decision_id, "sent");
    return { state: "sent", reason: "Sent by email" };
  } catch (e) {
    const { code, nothingSent } = mailError(e);
    if (nothingSent) {
      claims.delete(out.decision_id);
      return { state: "failed", reason: `Not sent: the mail server refused it (${code})` };
    }
    return { state: "failed", reason: `The mail server did not confirm the send (${code}): check the client's mailbox before sending again` };
  }
}

export async function deliver(out: Outgoing, opts: DeliverOpts = {}): Promise<Delivery> {
  if (out.channel === "email") return deliverEmail(out, opts);
  const hook = opts.hook ?? process.env.N8N_DELIVERY_WEBHOOK;
  const secret = opts.secret ?? process.env.N8N_DELIVERY_SECRET;
  const header = opts.header ?? (process.env.N8N_DELIVERY_HEADER || "x-countersign-secret");
  if (!hook || !secret) return { state: "not_sent", reason: "Not sent: the delivery service isn't connected" };
  // The workflow sends to the chat in the payload and refuses one without it, so a reply never lands in another chat.
  const chat_id = telegramChat(opts.firm ?? deliveryFirm(), out.client_id);
  if (!chat_id) return { state: "not_sent", reason: "Not sent: the client has no Telegram chat" };
  const prior = claims.get(out.decision_id);
  if (prior) return { state: "not_sent", reason: prior === "sent" ? "Not sent again: this reply was already sent" : "Not sent again: an earlier send of this reply is in flight or unconfirmed" };
  claims.set(out.decision_id, "pending");
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json", [header]: secret, "idempotency-key": out.decision_id },
      body: JSON.stringify({ ...out, chat_id, action: "approve", idempotency_key: out.decision_id }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      cache: "no-store",
    });
    // The workflow answers when it ends (responseMode lastNode). After Telegram took the text: the Deliveries row,
    // or {error} if that row failed (the log node continues on error). Gate's {deliver: false, reason}; an error status.
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (!res.ok || body?.deliver === false) {
      claims.delete(out.decision_id);
      return { state: "failed", reason: `Not sent: the delivery service ${res.ok ? `refused it (${body.reason})` : `answered ${res.status}`}` };
    }
    const logged = body?.status === "delivered";
    if (!logged && typeof body?.error !== "string") {
      return { state: "failed", reason: "The delivery service did not confirm the send: check the client's chat before sending again" };
    }
    claims.set(out.decision_id, "sent");
    // #580: say which chat it went to and which n8n execution sent it, so a reviewer can trace the send.
    if (logged) return { state: "sent", reason: sentReason(body.execution_id, isTestChat(chat_id, process.env)) };
    return { state: "sent", reason: `Sent by ${LABEL[out.channel]} (its Deliveries log row was not written)` };
  } catch (e) {
    // A timeout may still have sent, so the claim stays and a second click can't send it twice.
    if ((e as Error).name === "TimeoutError") {
      return { state: "failed", reason: `The delivery service did not confirm in ${SEND_TIMEOUT_MS / 1000}s: it may have been sent, check the client's chat before sending again` };
    }
    claims.delete(out.decision_id);
    return { state: "failed", reason: "Not sent: the delivery service is unreachable" };
  }
}
