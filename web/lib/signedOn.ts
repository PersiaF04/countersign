// What a decision was signed on (#278) and the one line that says what happened to it (#276).
import type { Case } from "./cases";
import type { Source } from "./deal";

export type SourceRef = Omit<Source, "excerpt">;
export type SignedOn = { figures: { id: string; pence: number }[]; sources: SourceRef[] };

const KEYS = ["file", "row", "page", "line", "message_id", "attachment", "cell"] as const;

/** The case's figure ids and pence, and each distinct source they cite (file plus row/page/line, no excerpt). */
export function signedOn(c: Case): SignedOn {
  const seen = new Map<string, SourceRef>();
  for (const s of c.figures.flatMap((f) => f.sources ?? [])) {
    const ref = Object.fromEntries(KEYS.filter((k) => s[k] != null).map((k) => [k, s[k]])) as SourceRef;
    seen.set(JSON.stringify(ref), ref);
  }
  return { figures: c.figures.map((f) => ({ id: f.id, pence: f.pence })), sources: [...seen.values()] };
}

const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

/** After an approval: who signed, what went with it and where it went, from the real save state only.
 * The decision webhook only logs; nothing here reaches the client, so the line never claims a send. */
export function resultLine(r: { by: string; signed_on?: SignedOn; persisted: boolean; via?: string | null; error?: string }) {
  if (!r.persisted) return `Approval not saved: ${r.error ?? "no decision store connected"}. Nothing was sent.`;
  const what = r.signed_on
    ? `on ${n(r.signed_on.figures.length, "figure")} with ${n(r.signed_on.sources.length, "source")} attached`
    : "(figures not recorded)";
  const where = r.via === "n8n" ? "saved to the n8n decision log, not sent to the client" : "saved in the decision log only, not sent";
  return `Countersigned by ${r.by} ${what} · ${where}`;
}
