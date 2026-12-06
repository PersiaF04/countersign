// Outbound email over plain SMTP (#228): the firm's own mailbox or any relay, from env. Off unless both
// COUNTERSIGN_SMTP_URL and COUNTERSIGN_MAIL_FROM are set. The URL holds the password, so it never leaves this file.
import nodemailer from "nodemailer";

export type Mail = { from: string; to: string; subject: string; text: string; messageId: string };
export type MailTransport = { sendMail(mail: Mail): Promise<unknown> };

/** The sender address when SMTP is configured, else undefined (sending by email stays off, as before #228). */
export function mailFrom(): string | undefined {
  const url = process.env.COUNTERSIGN_SMTP_URL?.trim(), from = process.env.COUNTERSIGN_MAIL_FROM?.trim();
  return url && from ? from : undefined;
}

let cached: { url: string; transport: MailTransport } | undefined;

/** One transport per SMTP URL; tests pass their own instead. */
export function smtpTransport(): MailTransport {
  const url = process.env.COUNTERSIGN_SMTP_URL?.trim() ?? "";
  if (cached?.url !== url) {
    cached = { url, transport: nodemailer.createTransport({ url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }) };
  }
  return cached.transport;
}

// Codes for a send the server refused before it took the message, so nothing went out and a retry is safe.
const NOTHING_SENT = new Set(["ECONNECTION", "EDNS", "EAUTH", "ETLS", "EENVELOPE", "ECONFIG"]);

/** Why a send failed, as a code only: a server's message can echo the login or the URL, so it is never shown. */
export function mailError(e: unknown): { code: string; nothingSent: boolean } {
  const code = typeof (e as { code?: unknown })?.code === "string" ? (e as { code: string }).code : "EUNKNOWN";
  return { code, nothingSent: NOTHING_SENT.has(code) };
}
