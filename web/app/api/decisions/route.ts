import { NextResponse } from "next/server";

import { guard, recordAudit, sees, type Caller } from "../../../lib/auth/guard";
import type { Deal } from "../../../lib/deal";
import { DECISION_KINDS, durableStore, list, record, type Decision, type DecisionKind } from "../../../lib/decisionLog";
import { decisionId, deliver, deliveryStatus, type Delivery } from "../../../lib/delivery";
import { firmCatches, loadedFirm, outputDir } from "../../../lib/engineOutput";
import { loadedCase as caseById } from "../cases/caseJson";
import { checkDraft } from "../../../lib/figureCheck";
import { REVIEWER } from "../../../lib/firm";
import { appendRelease } from "../../../lib/releases";
import { signedOn } from "../../../lib/signedOn";

const ITEM = /^(deal|question_for_maya|question:[\w.-]+|receipt:[\w.-]+|alert:[\w.-]+|case:[\w.-]+)$/;
const ACTIONS = ["approve", "edit", "hold", "reject"];
const SAVE_ONLY = "saved without sending, as the button said";

type Out = { persisted: boolean; via?: string; id?: string | number | null; mode?: string; reason?: string; error?: string };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

// Server-side re-check (#165): signed text reaches n8n only when every £ amount and date in it matches
// that case's engine figures, so a hand-made POST can't push an unchecked figure to the client.
// A failing text is dropped (the decision is still kept); text for a case we don't know is refused.
type Signed = Decision & { text_dropped?: string };
function gateText(body: Record<string, unknown> | null): { refuse?: string; dropped?: string } {
  if (!body || !str(body.text)) return {};
  const { case_id } = context(body, String(body.item));
  const kase = case_id ? caseById(case_id) : undefined;
  if (!kase) return { refuse: `unknown case ${case_id ?? "(none)"}: signed text not accepted` };
  let why: string | undefined;
  try {
    const { ok, unmatched } = checkDraft(String(body.text), kase.raw as Deal);
    if (!ok) why = `${unmatched.map((u) => u.text).join(", ")} ${unmatched.length > 1 ? "match" : "matches"} no checked figure`;
  } catch {
    why = "text could not be checked against the case figures";
  }
  if (why) delete body.text;
  return { dropped: why };
}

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

// An approval sends its signed text to the client (#412) only when the text passed the figure re-check and
// deliveryStatus says ready. The client is the checked case's own, never a caller-supplied client_id.
// With auth off anyone can post here, so only a signed-in reviewer's approval is sent.
async function sendIfReady(d: Decision, ctx: ReturnType<typeof context>, open: boolean, dropped?: string): Promise<Delivery> {
  if (open) return { state: "not_sent", reason: "Not sent: sending needs a signed-in reviewer, and sign-in is off here" };
  if (dropped) return { state: "not_sent", reason: `Not sent: ${dropped}` };
  if (!ctx.text) return { state: "not_sent", reason: "Not sent: no signed text" };
  const client = ctx.case_id ? caseById(ctx.case_id)?.client : undefined;
  if (!client || ctx.client_id !== client.id) return { state: "not_sent", reason: "Not sent: the case's client is unknown" };
  const status = await deliveryStatus(client.id, (client.contact || client.name).split(" ")[0]);
  if (!status.ready || !status.channel) return { state: "not_sent", reason: status.reason };
  return deliver({
    decision_id: decisionId(d.item, client.id, ctx.text), item: d.item, case_id: ctx.case_id, client_id: client.id,
    channel: status.channel, text: ctx.text, by: d.by, at: d.at,
  });
}

// #479: only a signed-in reviewer's recorded decision releases a bank_change hold, never a call-back note in an
// email (From headers are not authenticated). guard() already refuses a preparer; open mode is refused here.
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
async function release(who: Caller, body: Record<string, unknown>) {
  if (who.open) return NextResponse.json({ error: "releasing a hold needs a signed-in reviewer, and sign-in is off here" }, { status: 403 });
  const catch_id = str(body.catch_id), phone_called = str(body.phone_called), note = str(body.note), seen = body.new_account === null ? null : str(body.new_account);
  if (!catch_id || !phone_called || !note || seen === undefined) return NextResponse.json({ error: "catch_id, phone_called, note and new_account (null for a hold with no new details) required" }, { status: 400 });
  // The engine matches a release on client, catch id, bill and new details, so a reused id is never released.
  // The engine's catches as written now (#496), so a hold the engine added or changed since the build is the one checked.
  const f = loadedFirm(false), out = outputDir(false, f);
  if (who.firmId !== f.firmId) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (typeof out !== "string") return NextResponse.json(out, { status: 503 });
  const holds = firmCatches(f, out).flatMap(([client_id, cs]) => cs.map((c) => ({ client_id, c })))
    .filter(({ client_id, c }) => c.id === catch_id && c.kind === "bank_change" && (!body.client_id || body.client_id === client_id));
  if (!holds.length) return NextResponse.json({ error: `no bank_change hold ${catch_id}` }, { status: 404 });
  if (holds.length > 1) return NextResponse.json({ error: `client_id required: ${catch_id} is held for more than one client` }, { status: 400 });
  const [{ client_id, c: held }] = holds;
  if (!digits(held.known_phone) || digits(phone_called) !== digits(held.known_phone)) {
    return NextResponse.json({ error: "phone_called must be the payee's number on file" }, { status: 400 });
  }
  // The call confirmed the details the reviewer saw; if the engine has changed them since, it doesn't cover these.
  if (seen !== (held.new_account ?? null)) return NextResponse.json({ error: "the hold's new bank details changed since you saw them: call again" }, { status: 409 });
  const decision: Decision = {
    item: `alert:${catch_id}`, action: "release", kind: "bank_change.released", by: who.user.name, note,
    at: new Date().toISOString(), catch_id, client_id, invoice: held.invoice ?? null, new_account: held.new_account ?? null, phone_called,
  };
  recordAudit(who, "hold_released", catch_id, `phone_called:${phone_called}`);
  const file = appendRelease(decision); // never delivers: a release is a record, not a reply to the client
  const log = await record({ ...decision, persisted: file.written, via: file.written ? "releases" : null, id: null, error: file.error });
  return NextResponse.json({ persisted: file.written, ...(file.error && { error: file.error }), decision, log });
}

export const dynamic = "force-dynamic";

// Decision history, most recent first. `durable: false` means session-only (or store down); the UI says so.
export async function GET(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  if (!sees(who, loadedFirm(who.open).firmId)) return NextResponse.json({ store: "memory", durable: false, decisions: [] });
  return NextResponse.json(await list());
}

// Every outcome, saved to n8n or not, goes into the history with its real n8n state. Per CONTRACT.md,
// with no n8n webhook a successful durable log write (SQLite or KV) counts as the save (`via: "sqlite"|"kv"`).
async function reply(out: Out, decision: Signed, saves: string | null = null) {
  const why = saves ? `N8N_DECISION_WEBHOOK not set: kept in the ${saves === "kv" ? "KV" : "SQLite"} log only` : out.error ?? out.reason;
  const log = await record({ ...decision, persisted: out.persisted, via: out.via ?? null, id: out.id ?? null, error: why });
  const res = saves && log.store === saves && !log.error ? { persisted: true, via: saves, id: null } : out;
  const { delivery, text_dropped } = decision;
  return NextResponse.json({ ...res, decision, log, ...(delivery && { delivery }), ...(text_dropped && { textDropped: text_dropped }) });
}

export async function POST(req: Request) {
  const who = guard(req, "countersign", true);
  if (who instanceof Response) return who;
  const body = await req.json().catch(() => null);
  if (body?.kind === "bank_change.released") return release(who, body);
  const gate = gateText(body);
  if (gate.refuse) return NextResponse.json({ error: gate.refuse }, { status: 404 });
  if (!body || !ITEM.test(String(body.item)) || !ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "item and action required" }, { status: 400 });
  }
  // #456: a missing kind is an answer; anything other than the two kinds is refused, never guessed.
  const kind = (body.kind ?? "answer") as DecisionKind;
  if (!DECISION_KINDS.includes(kind)) return NextResponse.json({ error: `kind must be ${DECISION_KINDS.join(" or ")}` }, { status: 400 });
  // #453: `deliver` is the button's promise at click time; false means save-only, absent keeps today's behaviour.
  if (body.deliver !== undefined && typeof body.deliver !== "boolean") return NextResponse.json({ error: "deliver must be true or false" }, { status: 400 });
  const ctx = context(body, String(body.item));
  const signed = signedCase(String(body.item), ctx.case_id);
  const decision: Decision = {
    item: String(body.item),
    action: String(body.action),
    kind,
    by: who.open ? String(body.by ?? REVIEWER) : who.user.name,
    note: String(body.note ?? ""),
    at: new Date().toISOString(),
    ...(signed && { signed_on: signedOn(signed) }),
  };
  recordAudit(who, "decision", decision.item, decision.action);
  const hook = process.env.N8N_DECISION_WEBHOOK;
  if (gate.dropped) (decision as Signed).text_dropped = gate.dropped;
  // Only an approved answer sends; a resolved catch is a record and never delivers (#456).
  if (decision.action === "approve" && kind === "answer") {
    decision.delivery = body.deliver === false ? { state: "not_sent", reason: SAVE_ONLY } : await sendIfReady(decision, ctx, who.open, gate.dropped);
  }
  // With no webhook the log is the only copy, so it keeps the checked reply and its case/client too.
  if (!hook) return reply({ persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved" }, { ...decision, ...ctx }, durableStore());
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
