import { NextResponse } from "next/server";

const ITEM = /^(deal|question_for_maya|receipt:[\w.-]+|alert:[\w.-]+)$/;
const ACTIONS = ["approve", "edit", "hold"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !ITEM.test(String(body.item)) || !ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "item and action required" }, { status: 400 });
  }
  const decision = {
    item: String(body.item),
    action: String(body.action),
    by: String(body.by ?? "Fiona"),
    note: String(body.note ?? ""),
    at: new Date().toISOString(),
  };
  const hook = process.env.N8N_DECISION_WEBHOOK;
  if (!hook) return NextResponse.json({ persisted: false, mode: "offline", reason: "N8N_DECISION_WEBHOOK not set: decision not saved", decision });
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(decision),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return NextResponse.json({ persisted: false, error: `webhook ${res.status}`, decision });
    const stored = await res.json().catch(() => null);
    return NextResponse.json({ persisted: true, via: "n8n", id: stored?.id ?? null, decision });
  } catch (e) {
    const error = (e as Error).name === "TimeoutError"
      ? "n8n did not confirm in 8s: the decision may still have been saved, check n8n before retrying"
      : "webhook unreachable: decision not saved in n8n";
    return NextResponse.json({ persisted: false, mode: "offline", error, decision });
  }
}
