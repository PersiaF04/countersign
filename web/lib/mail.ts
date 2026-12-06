// Outbound email over plain SMTP (#228): the firm's own mailbox or any relay, from env. Off unless both
// COUNTERSIGN_SMTP_URL and COUNTERSIGN_MAIL_FROM are set. The URL holds the password, so it never leaves this file.
import nodemailer from "nodemailer";

export type Mail = { from: string; to: string; subject: string; text: string; messageId: string };
export type MailTransport = { sendMail(mail: Mail): Promise<unknown> };

const ADDRESS = /^(?:[^<>]*<)?[^\s<>@]+@([^\s<>@]+\.[^\s<>@]+)>?$/;

/** The sender when SMTP is configured and the sender is an address, else undefined (email stays off, as before #228). */
export function mailFrom(): { from: string; domain: string } | undefined {
  const url = process.env.COUNTERSIGN_SMTP_URL?.trim(), from = process.env.COUNTERSIGN_MAIL_FROM?.trim() ?? "";
  const domain = ADDRESS.exec(from)?.[1];
  return url && domain ? { from, domain } : undefined;
}

let cached: { url: string; transport: MailTransport } | undefined;

/** One transport per SMTP URL; tests pass their own instead. `smtp://` must upgrade with STARTTLS, so no reply goes in clear. */
export function smtpTransport(): MailTransport {
  const url = process.env.COUNTERSIGN_SMTP_URL?.trim() ?? "";
  if (cached?.url !== url) {
    const bare = new URL(url);
    bare.search = ""; // URL options would override the ones below, e.g. ?ignoreTLS=true; host, port and login are kept
    cached = { url, transport: nodemailer.createTransport({ url: bare.toString(), requireTLS: true, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }) };
  }
  return cached.transport;
}

// Codes for a send the server refused before it took the message, so nothing went out and a retry is safe.
// ECONNECTION is not one: nodemailer also raises it when the line drops after DATA, when the server may have queued it.
const NOTHING_SENT = new Set(["EDNS", "EAUTH", "ETLS", "EENVELOPE", "ECONFIG"]);

/** Why a send failed, as a code only: a server's message can echo the login or the URL, so it is never shown. */
export function mailError(e: unknown): { code: string; nothingSent: boolean } {
  const { code: c, responseCode } = (e ?? {}) as { code?: unknown; responseCode?: unknown };
  const code = typeof c === "string" ? c : "EUNKNOWN";
  const rejected = code === "EMESSAGE" && typeof responseCode === "number" && responseCode >= 400; // the server answered no
  return { code, nothingSent: NOTHING_SENT.has(code) || rejected };
}
