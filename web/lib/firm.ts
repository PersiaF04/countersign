// The reviewing firm, read from public/data/firm.json (engine/CONTRACT.md). Case data has no reviewer yet,
// so client-facing views read names and the sign-off line from here.
import type { Source } from "./deal";
import raw from "../public/data/firm.json";

export type Role = "reviewer" | "preparer";
export type ChannelStatus = "live" | "limited" | "not_connected";
export interface Reviewer { id: string; name: string; role: Role; tel?: string; source?: Source }
export interface Channel { id: string; label: string; status: ChannelStatus; address?: string; url?: string; note?: string }
export interface Firm {
  schemaVersion: 1;
  id: string;
  name: string;
  sample: boolean;
  timezone: string;
  signOff: string;
  source?: Source;
  reviewers: Reviewer[];
  channels: Channel[];
}

/** Reads a firm.json; a new firm may leave the lists and sign-off out. */
export function parseFirm(r: Record<string, unknown>): Firm {
  if (r.schemaVersion !== 1) throw new Error(`firm.json schemaVersion ${String(r.schemaVersion)} is not supported`);
  return {
    schemaVersion: 1,
    id: String(r.id),
    name: String(r.name),
    sample: r.sample === true,
    timezone: typeof r.timezone === "string" ? r.timezone : "Europe/London",
    signOff: typeof r.signOff === "string" ? r.signOff : "",
    source: r.source as Source | undefined,
    reviewers: (r.reviewers ?? []) as Reviewer[],
    channels: (r.channels ?? []) as Channel[],
  };
}

export const FIRM_CONFIG: Firm = parseFirm(raw);
const lead = FIRM_CONFIG.reviewers.find((p) => p.role === "reviewer");

export const REVIEWER = lead?.name ?? "";
export const REVIEWER_FIRST = REVIEWER.split(" ")[0];
export const FIRM = FIRM_CONFIG.name;
export const REVIEWER_TEL = lead?.tel ? `tel:${lead.tel}` : "";
export const IS_SAMPLE_FIRM = FIRM_CONFIG.sample;
export const SAMPLE_FIRM_HREF = "/desk?firm=sample";
export const SAMPLE_DATA_LABEL = "Sample data";
