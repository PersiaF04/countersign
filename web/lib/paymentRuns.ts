// POST /api/payment-runs contract (#461): check a payment run from the browser. Prose: docs/api.md. The result is
// payment_run.json (engine/CONTRACT.md, schemaVersion 1) plus the held lines as CSV. Owned by web/lib (Claude);
// the /payments screen (Devin, #344) builds against it.

export const RUN_MAX_BYTES = 5 * 1024 * 1024;
export const RUN_TYPES = ["csv", "txt"] as const;
export type RunFileType = (typeof RUN_TYPES)[number];
/** The audit action each check writes, with counts only (never payees or amounts). */
export const RUN_AUDIT_ACTION = "payment_run_checked";

/** The multipart form, as plain fields. `date` is the pay date the run is checked for (default: the server's today). */
export interface PaymentRunRequest { file: Blob; client: string; date?: string }

export type RunStatus = "pass" | "hold" | "check";
export type RunReasonCode =
  | "bank_details_differ" | "bank_change_request" // hold
  | "first_time_payee" | "no_details_on_file" | "amount_unusual" | "duplicate" | "amount_not_positive" // check
  | "matches_history"; // pass

/** `root: "firm"` marks the run file; for an uploaded run `file` is the sanitised upload name, which is not stored. */
export interface RunFileSource { file: string; row?: number; line?: number; page?: number; message_id?: string; excerpt?: string; root?: "firm" }
/** A `source: xero` client's synced bill or bank line: no file, a Xero link instead; `row` is the Xero record id. */
export interface RunXeroSource { system: "xero"; id: string; url: string; updated: string; row?: string; excerpt?: string }
export type RunSource = RunFileSource | RunXeroSource;
export const isXeroSource = (s: RunSource): s is RunXeroSource => "system" in s && s.system === "xero";
/** A reason's sources may be Xero records; the line's own `source` is always the run file. */
export interface RunReason { code: RunReasonCode; text: string; sources: RunSource[] }

export interface RunLine {
  n: number; payee: string; account: string; pence: number; display: string; reference: string; invoice: string | null;
  source: RunFileSource; status: RunStatus; reasons: RunReason[];
}

/** payment_run.json, schemaVersion 1 (engine/CONTRACT.md). */
export interface PaymentRun {
  schemaVersion: 1; client: string; name: string; date: string;
  run: { file: string; format: "csv" | "bacs_std18"; lines: number; pence: number; display: string };
  summary: { pass: number; hold: number; check: number; held_pence: number; held_display: string };
  lines: RunLine[];
}

/** 200 body: the check, and `heldCsv`, payment_run_held.csv inline (header row only when nothing is held). */
export interface PaymentRunResponse extends PaymentRun { heldCsv: string }

/** The run file's type by extension, if its bytes are text (a .txt Standard 18 file must be ASCII); else undefined (415). */
export function runFileType(name: string, data: Uint8Array): RunFileType | undefined {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() as RunFileType | undefined;
  if (!ext || !RUN_TYPES.includes(ext) || data.includes(0)) return undefined;
  return ext === "txt" && data.some((b) => b > 0x7f) ? undefined : ext;
}

/** The audit detail: counts only. */
export const auditDetail = ({ run, summary: s }: PaymentRun) => `${run.lines} lines: ${s.pass} pass, ${s.hold} hold, ${s.check} check`;
