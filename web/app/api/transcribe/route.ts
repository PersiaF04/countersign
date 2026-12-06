// POST /api/transcribe: a raw audio body (WhatsApp voice notes arrive as audio/ogg
// opus) → { text }. Speech-to-text is ElevenLabs scribe_v1 via the shared helper
// in lib/stt.ts, the same code /api/voice and /api/whatsapp use. With no key this
// returns a labelled error rather than an empty transcript.
import { guard } from "../../../lib/auth/guard";
import { transcribe } from "../../../lib/stt";

export async function POST(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    return Response.json({ text: "", error: "Transcription off: no ElevenLabs key configured." }, { status: 503 });
  }
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("audio/")) {
    return Response.json({ text: "", error: `Expected an audio/* body, got "${type || "no content-type"}".` }, { status: 415 });
  }
  const audio = new Blob([await req.arrayBuffer()], { type });
  if (audio.size === 0) {
    return Response.json({ text: "", error: "Empty audio body." }, { status: 400 });
  }
  // Public endpoint spending ElevenLabs credits: voice notes are seconds, not megabytes.
  const MAX = 10 * 1024 * 1024;
  if (audio.size > MAX) {
    return Response.json({ text: "", error: `Audio too large: ${audio.size} bytes, cap is 10 MB.` }, { status: 413 });
  }
  try {
    const text = await transcribe(audio, key, "voice-note.ogg");
    return Response.json({ text });
  } catch (e) {
    return Response.json({ text: "", error: `ElevenLabs speech-to-text failed: ${(e as Error).message}` }, { status: 502 });
  }
}
