// POST /api/voice-reply: n8n sends a reply the reviewer has countersigned; this returns the text
// with the rule line appended, spoken by ElevenLabs when ELEVENLABS_API_KEY is set. Without a key,
// or if text-to-speech fails, it returns the text only with spoken: false and a fallback_reason.
// Callers must send the shared VOICE_REPLY_SECRET as x-voice-reply-secret; with it unset, nothing is spoken.
import { guard } from "../../../lib/auth/guard";
import { loadedCase as caseById } from "../cases/caseJson";
import { REVIEWER } from "../../../lib/firm";
import { composeReply } from "../../../lib/pocketFd";
import { speak } from "../../../lib/tts";

const MAX_CHARS = 1200;

export async function POST(req: Request): Promise<Response> {
  const secret = process.env.VOICE_REPLY_SECRET;
  if (secret && req.headers.get("x-voice-reply-secret") !== secret) {
    return Response.json({ error: "Missing or wrong x-voice-reply-secret." }, { status: 401 });
  }
  if (!secret) {
    const who = guard(req, undefined, true); // no shared secret: a signed-in user of this firm (open while auth is off)
    if (who instanceof Response) return who;
  }
  const body = (await req.json().catch(() => null)) as { case_id?: string; text?: string; action?: string; by?: string } | null;
  const c = caseById(String(body?.case_id ?? ""));
  if (!c) return Response.json({ error: "Unknown case_id." }, { status: 404 });
  const signed = typeof body?.text === "string" ? body.text.trim() : "";
  if (!signed || signed.length > MAX_CHARS) {
    return Response.json({ error: `Expected the countersigned reply as text, 1 to ${MAX_CHARS} characters.` }, { status: 400 });
  }
  if (!["approve", "edit"].includes(String(body?.action)) || body?.by !== REVIEWER) {
    return Response.json({ error: `Not countersigned: needs action approve or edit by ${REVIEWER}.` }, { status: 409 });
  }
  const { text, rule } = composeReply(c, signed);
  const out = { case_id: c.id, client: c.client.contact, text, rule, countersigned_by: body.by };
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ ...out, spoken: false, fallback_reason: "voice not connected: no ElevenLabs key" });
  if (!secret) return Response.json({ ...out, spoken: false, fallback_reason: "voice not connected: VOICE_REPLY_SECRET not set" });
  try {
    return Response.json({ ...out, spoken: true, audio: await speak(text, key), mime: "audio/mpeg" });
  } catch (e) {
    const status = /^text-to-speech \d+/.exec((e as Error).message)?.[0];
    return Response.json({ ...out, spoken: false, fallback_reason: `ElevenLabs refused${status ? ` (${status})` : ""}: send as text` });
  }
}
