// POST /api/intake contract (#330): request fields, response shape and the upload limits. Prose: docs/api.md.
// Owned by web/lib (Claude); the Telegram, WhatsApp and upload channels (Devin, #330) build against it.

export const CHANNELS = ["telegram", "whatsapp", "upload", "email"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Unrouted items wait here for the reviewer; the engine never guesses a client. */
export const INBOX = "_inbox";
export const MAX_BYTES = 10 * 1024 * 1024;
export const TYPES = ["jpg", "jpeg", "png", "heic", "pdf", "eml", "csv"] as const;
export type FileType = (typeof TYPES)[number];

/** The checked read of a receipt (`/api/receipt-read` plus the supplier), sent as the `read` form field in JSON. */
export interface IntakeRead { amount_pence: number; date: string | null; supplier: string; replayed?: boolean }

/** The multipart form, as plain fields. `file` is the `file` part. */
export interface IntakeRequest {
  file: Blob;
  channel: Channel;
  client?: string;
  sender: string;
  received_at: string;
  read?: IntakeRead;
}

export interface BankLine { date: string; pence: number; payee: string; source: unknown; sources?: unknown }

export interface IntakeMatch { bank_line: BankLine; confidence: "high" | "medium"; reason: string }

/** Where the engine proposes the item belongs. A reviewer still decides. */
export interface IntakeProposal { client: string; kind: "document" | "file" | "message" | "transaction"; match?: IntakeMatch }

export interface IntakeResponse {
  id: string;
  stored: { hash: string; path: string };
  duplicate: boolean;
  proposal: IntakeProposal | null;
  needs_review: true;
}

/** Last path segment only, safe characters, no leading dots, at most 80 characters. */
export function sanitiseName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const safe = base.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80).replace(/^\.+/, ""); // cut first, so the cut can't leave a leading dot
  return safe || "file";
}

const startsWith = (head: Uint8Array, bytes: number[], at = 0) => bytes.every((b, i) => head[at + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const isText = (head: Uint8Array) => !head.includes(0);

/** The allowed type of a file by its extension, if its first bytes agree; otherwise undefined (415). */
export function fileType(name: string, head: Uint8Array): FileType | undefined {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() as FileType | undefined;
  if (!ext || !TYPES.includes(ext)) return undefined;
  const ok = {
    jpg: () => startsWith(head, [0xff, 0xd8, 0xff]),
    jpeg: () => startsWith(head, [0xff, 0xd8, 0xff]),
    png: () => startsWith(head, [0x89, 0x50, 0x4e, 0x47]),
    pdf: () => startsWith(head, ascii("%PDF-")),
    heic: () => startsWith(head, ascii("ftyp"), 4) && /^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(String.fromCharCode(...head.slice(8, 12))),
    eml: () => isText(head),
    csv: () => isText(head),
  }[ext];
  return ok() ? ext : undefined;
}
