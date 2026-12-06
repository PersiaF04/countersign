// POST /api/whatsapp/send {to, body}: send a WhatsApp message via Twilio, team numbers only.
import { guard } from "../../../../lib/auth/guard";
import dealJson from "../../../../public/data/deal.json";
import type { Deal } from "../../../../lib/deal";
import { checkDraft } from "../../../../lib/figureCheck";
import { basicAuth, isAllowed } from "../../../../lib/twilio";

export async function POST(req: Request): Promise<Response> {
  const who = guard(req, "countersign", true);
  if (who instanceof Response) return who;
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM ?? "whatsapp:+14155238886";
  if (!sid || !token) return Response.json({ status: "whatsapp off", reason: "Twilio env not set" });
  try {
    const { to, body } = (await req.json().catch(() => ({}))) as { to?: string; body?: string };
    if (!to || !body) return Response.json({ status: "error", error: "to and body required" }, { status: 400 });
    if (!isAllowed(to)) return Response.json({ status: "refused", error: "not a team test number (WHATSAPP_ALLOWED)" }, { status: 403 });
    const check = checkDraft(body, dealJson as unknown as Deal);
    if (!check.ok) return Response.json({ status: "rejected", unmatched: check.unmatched }, { status: 422 });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { authorization: basicAuth(sid, token), "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ From: from, To: to.startsWith("whatsapp:") ? to : `whatsapp:${to}`, Body: body }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) return Response.json({ status: "error", error: `twilio ${res.status}: ${data.message ?? ""}` }, { status: 502 });
    return Response.json({ status: "sent", sid: data.sid });
  } catch (e) {
    return Response.json({ status: "error", error: (e as Error).message }, { status: 502 });
  }
}
