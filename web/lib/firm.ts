// The reviewing firm, read from its firm.json (engine/firm.py reads the same file). Case data has no reviewer
// yet, so client-facing views read it from here.
import firmJson from "../../samples/keane-keith/firm.json"; // keep in step with FIRM_DIR

export type Person = { id: string; name: string; role: "reviewer" | "preparer" };
export type EmailLink = { address: string; status: "connected" | "failing"; provider?: string; checkedAt?: string; error?: string };
export type FirmEmail = { inbound: EmailLink | null; sending: EmailLink | null };
export type DeliveryChannel = "telegram" | "whatsapp" | "email";
export type Firm = {
  schemaVersion: 1;
  id: string;
  name: string;
  reviewers: Person[];
  signOff: string;
  timezone: string;
  channels: string[];
  telegramBot?: string;
  /** Where signed replies go for each client id; a client left out has no delivery channel yet. */
  clientChannels?: Record<string, DeliveryChannel>;
  /** The address a client's signed replies go to when its channel is email (#228). */
  clientEmails?: Record<string, string>;
  /** The Telegram chat id a client's signed replies go to when its channel is telegram (#570). */
  clientTelegramChats?: Record<string, string | number>;
  sample?: boolean;
  email: FirmEmail;
};

/** A new firm may leave its reviewers, channels and sign-off line out; they read as empty. */
export function loadFirm(raw: unknown = firmJson): Firm {
  const f = raw as Firm;
  if (f.schemaVersion !== 1) throw new Error(`firm.json: schemaVersion ${String(f.schemaVersion)}, expected 1`);
  return { ...f, reviewers: f.reviewers ?? [], channels: f.channels ?? [], signOff: f.signOff ?? "", timezone: f.timezone ?? "Europe/London",
    email: { inbound: f.email?.inbound ?? null, sending: f.email?.sending ?? null } };
}

export const firm = loadFirm();
const byRole = (role: Person["role"]) => firm.reviewers.find((p) => p.role === role);

export const REVIEWER = byRole("reviewer")?.name ?? "";
export const REVIEWER_FIRST = REVIEWER.split(" ")[0];
export const FIRM = firm.name;
export const SIGN_OFF = firm.signOff;
export const REVIEWER_TEL = process.env.NEXT_PUBLIC_FIRM_TEL ?? "tel:+442079460190";
export const IS_SAMPLE_FIRM = firm.sample === true;
export const SAMPLE_FIRM_HREF = "/desk?firm=sample";
export const SAMPLE_DATA_LABEL = "Sample data";
/** Repo-relative folder the loaded firm.json and its client manifests live in. */
export const FIRM_DIR = ["samples", "keane-keith"];
export const TELEGRAM_BOT_URL = firm.telegramBot ? `https://t.me/${firm.telegramBot}` : "";
