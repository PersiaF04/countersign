// POST /api/whatsapp: Twilio WhatsApp Sandbox inbound webhook. Team numbers only
// (WHATSAPP_ALLOWED). Every reply is built from deal.json and must pass checkDraft.
import dealJson from "../../../public/data/deal.json";
import type { Deal } from "../../../lib/deal";
import { checkDraft } from "../../../lib/figureCheck";
import { answerFor, findScenario, isWhatIf, NO_SCENARIO } from "../../../lib/scenario";
import { transcribe } from "../../../lib/stt";
import { basicAuth, isAllowed, publicUrl, validSignature } from "../../../lib/twilio";
import { parsePayload, type WhatsAppFields } from "../../../lib/whatsappPayload";

const FALLBACK = "I'll check with your reviewer";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const twiml = (msg: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${esc(msg)}</Message></Response>`, {
    headers: { "content-type": "text/xml" },
  });

function verdictReply(deal: Deal): string {
  const lines = [deal.verdict.headline ?? deal.verdict.answer];
  for (const a of deal.alerts.filter((x) => x.id.startsWith("phish.bluebell"))) {
    const bill = [a.invoice, a.due ? `due ${a.due}` : ""].filter(Boolean).join(", ");
    lines.push(`Alert: ${a.title}. Hold the ${a.amount?.display ?? ""} payment${bill ? ` (${bill})` : ""}. ${a.action ?? ""}`.trim());
  }
  return lines.join("\n\n");
}

async function voiceText(fields: WhatsAppFields): Promise<string | null> {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN, key = process.env.ELEVENLABS_API_KEY;
  if (!key || !sid || !token) return null;
  const media = await fetch(fields.MediaUrl0, { headers: { authorization: basicAuth(sid, token) } });
  if (!media.ok) throw new Error(`media ${media.status}`);
  return transcribe(await media.blob(), key, "voice-note.ogg");
}

export async function POST(req: Request): Promise<Response> {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return Response.json({ status: "whatsapp off", reason: "TWILIO_AUTH_TOKEN not set" });
  try {
    const parsed = parsePayload(req.headers.get("content-type"), await req.text());
    if (!parsed.ok) return Response.json({ status: "error", error: parsed.error }, { status: parsed.status });
    const { params, fields } = parsed;
    if (!validSignature(token, publicUrl(req), params, req.headers.get("x-twilio-signature") ?? "")) {
      return new Response("invalid signature", { status: 403 });
    }
    if (!isAllowed(fields.From)) return new Response("<Response/>", { headers: { "content-type": "text/xml" } });

    const deal = dealJson as unknown as Deal;
    let text = fields.Body;
    if (fields.NumMedia > 0 && fields.MediaContentType0.startsWith("audio/")) {
      const heard = await voiceText(fields).catch(() => "");
      if (heard === null) return twiml("Voice notes are off right now; please type the question.");
      if (!heard) return twiml(FALLBACK);
      text = heard;
    }
    const reply = isWhatIf(text) ? ((s) => (s ? answerFor(s) : NO_SCENARIO))(findScenario(deal, text)) : verdictReply(deal);
    return twiml(checkDraft(reply, deal).ok ? reply : FALLBACK);
  } catch (e) {
    console.error("whatsapp", (e as Error).message);
    return twiml(FALLBACK);
  }
}
