// Decision kinds, with no imports so client components can use them (#499): decisionLog.ts sits beside the
// SQLite adapters and would pull node:fs into the client bundle. decisionLog.ts re-exports these for the server.
// `kind` (#456): "answer" is a verdict on a reply, receipt or alert; "catch.resolved" is "Mark as dealt with"
// on a catch and never delivers. Entries logged before it have no `kind` and read as "answer" (kindOf).
// "bank_change.released" (#479): a signed-in reviewer called the payee on the number on file and releases the hold
// on `catch_id`; it carries `catch_id` and `phone_called` and never delivers.
export const DECISION_KINDS = ["answer", "catch.resolved", "bank_change.released"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];
export const kindOf = (d: { kind?: string }): DecisionKind =>
  DECISION_KINDS.find((k) => k !== "answer" && k === d.kind) ?? "answer";
