import { guard } from "../../../lib/auth/guard";
import { NextResponse } from "next/server";

const FALLBACK = "https://persiaf04.app.n8n.cloud/webhook/larkhall-bank-change";

// Forwards the Bluebell look-alike bank-change email to n8n, which logs the payment HOLD.
export async function POST(req: Request) {
  const who = guard(req, undefined, true);
  if (who instanceof Response) return who;
  const body = await req.json().catch(() => ({}));
  const hook = process.env.N8N_HOLD_WEBHOOK || FALLBACK;
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8_000),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) return NextResponse.json({ logged: false, error: `webhook ${res.status}` });
    const first = Array.isArray(j) ? j[0] : j;
    const id = first?.log_id ?? first?.id ?? first?.executionId ?? null;
    return NextResponse.json({ logged: true, via: "n8n", id });
  } catch (e) {
    const error = (e as Error).name === "TimeoutError"
      ? "n8n did not confirm in 8s: the hold may still have been saved, check n8n before retrying"
      : "webhook unreachable: hold not saved in n8n";
    return NextResponse.json({ logged: false, mode: "offline", error });
  }
}
