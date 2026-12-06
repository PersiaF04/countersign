import { NextResponse } from "next/server";

import { caseById } from "../../../lib/cases";
import { kvConfigured, list, record, type Decision } from "../../../lib/decisionLog";
import { REVIEWER } from "../../../lib/firm";
import { signedOn } from "../../../lib/signedOn";

const ITEM = /^(deal|question_for_maya|question:[\w.-]+|receipt:[\w.-]+|alert:[\w.-]+|case:[\w.-]+)$/;
const ACTIONS = ["approve", "edit", "hold", "reject"];

type Out = { persisted: boolean; via?: string; id?: string | number | null; mode?: string; reason?: string; error?: string };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

// The signed reply and its case/client ride along to n8n; keys are left out when unknown, never guessed.
function context(body: Record<string, unknown>, item: string) {
  const derived = item === "deal" ? "larkhall-deal-check" : /^(case|question):(.+)$/.exec(item)?.[2];
  const case_id = str(body.case_id) ?? derived;
  const client_id = str(body.client_id) ?? (case_id ? caseById(case_id)?.client.id : undefined);
  const text = str(body.text);
  return { ...(case_id && { case_id }), ...(client_id && { client_id }), ...(text && { text }) };
}

// The snapshot follows the item, never a caller-supplied case_id that disagrees with it: a case/question
// item names its case, and an alert or receipt must belong to the case it claims.
function signedCase(item: string, caseId?: string) {
  const named = item === "deal" ? "larkhall-deal-check" : /^(?:case|question):(.+)$/.exec(item)?.[1];
  const c = caseById(named ?? caseId ?? "");
  const alert = /^alert:(.+)$/.exec(item)?.[1];
  if (!c || (alert && !c.alerts.some((a) => a.id === alert)) || item.startsWith("receipt:")) return undefined;
  return c;
}

export const dynamic = "force-dynamic";

// Decision history, most recent first. `durable: false` means session-only (or store down); the UI says so.
export async function GET() {
  return NextResponse.json(await list());
}

// Every outcome, saved to n8n or not, goes into the history with its real n8n state. Per CONTRACT.md,
// with no n8n webhook a successful durable KV write counts as the save (`via: "kv"`).
async function reply(out: Out, decision: Decision, kvSaves = false) {
  const why = kvSaves ? "N8N_DECISION_WEBHOOK not set: kept in the KV log only" : out.error ?? out.reason;
  const log = await record({ ...decision, persisted: out.persisted, via: out.via ?? null, id: out.id ?? null, error: why });
  const res = kvSaves && log.store === "kv" && !log.error ? { persisted: true, via: "kv", id: null } : out;
  return NextResponse.json({ ...res, decision, log });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !ITEM.test(String(body.item)) || !ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "item and action required" }, { status: 400 });
  }
  const ctx = context(body, String(body.item));
  const signed = signedCase(String(body.item), ctx.case_id);
  const decision: Decision = {
    item: String(body.item),
    action: String(body.action),
    by: String(body.by ?? REVIEWER),
    note: String(body.note ?? ""),
    at: new Date().toISOString(),
    ...(signed && { signed_on: signedOn(signed) }),
  };
  const hook = process.env.N8N_DECISION_WEBHOOK;
  if (!hook) return reply({ persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved" }, decision, kvConfigured());
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...decision, ...ctx }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return reply({ persisted: false, error: `webhook ${res.status}` }, decision);
    const stored = await res.json().catch(() => null);
    return reply({ persisted: true, via: "n8n", id: stored?.id ?? null }, decision);
  } catch (e) {
    const error = (e as Error).name === "TimeoutError"
      ? "n8n did not confirm in 8s: the decision may still have been saved, check n8n before retrying"
      : "webhook unreachable: decision not saved in n8n";
    return reply({ persisted: false, mode: "offline", error }, decision);
  }
}
