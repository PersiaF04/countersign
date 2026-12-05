import { NextResponse } from "next/server";

import { list, record, type Decision } from "../../../lib/decisionLog";

const ITEM = /^(deal|receipt:[\w.-]+|alert:[\w.-]+)$/;
const ACTIONS = ["approve", "edit", "hold"];

type Out = { persisted: boolean; via?: string; id?: string | number | null; mode?: string; reason?: string; error?: string };

export const dynamic = "force-dynamic";

// Decision history, most recent first. `durable: false` means session-only (or store down); the UI says so.
export async function GET() {
  return NextResponse.json(await list());
}

// Every outcome, saved to n8n or not, goes into the history with its real persisted/error state.
async function reply(out: Out, decision: Decision) {
  const log = await record({ ...decision, persisted: out.persisted, via: out.via ?? null, id: out.id ?? null, error: out.error ?? out.reason });
  return NextResponse.json({ ...out, decision, log });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !ITEM.test(String(body.item)) || !ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "item and action required" }, { status: 400 });
  }
  const decision: Decision = {
    item: String(body.item),
    action: String(body.action),
    by: String(body.by ?? "Fiona"),
    note: String(body.note ?? ""),
    at: new Date().toISOString(),
  };
  const hook = process.env.N8N_DECISION_WEBHOOK;
  if (!hook) return reply({ persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved" }, decision);
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(decision),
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
