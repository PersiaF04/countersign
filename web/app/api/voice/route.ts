// POST /api/voice: Maya asks a what-if out loud (multipart "audio") or typed (JSON {text}).
// Speech-to-text and text-to-speech are ElevenLabs; the answer is built only from the
// engine's scenario table in deal.json, never from a model.
import dealJson from "../../../public/data/deal.json";
import type { Deal } from "../../../lib/deal";
import { answerFor, findScenario, NO_SCENARIO } from "../../../lib/scenario";
import { transcribe } from "../../../lib/stt";
import { speak } from "../../../lib/tts";

export async function POST(req: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  const deal = dealJson as unknown as Deal;
  let transcript = "";
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const audio = (await req.formData()).get("audio");
      if (!(audio instanceof Blob)) return Response.json({ error: "no audio" }, { status: 400 });
      if (!key) return Response.json({ voice: false, error: "Voice off: no ElevenLabs key. Type the question instead." });
      transcript = await transcribe(audio, key);
    } else {
      transcript = String(((await req.json()) as { text?: string }).text ?? "");
    }
    const scenario = findScenario(deal, transcript);
    if (!scenario) {
      return Response.json({ voice: !!key, transcript, scenario: null, answer: NO_SCENARIO });
    }
    const answer = answerFor(scenario);
    if (!key) return Response.json({ voice: false, transcript, scenario, answer });
    let ttsError = "";
    const audio = await speak(answer, key).catch((e: Error) => { ttsError = e.message; console.error("tts", e.message); return null; });
    return Response.json({ voice: audio !== null, transcript, scenario, answer, audio, ...(audio ? {} : { error: "Spoken answer unavailable (ElevenLabs refused text-to-speech); showing text.", detail: ttsError }) });
  } catch (e) {
    return Response.json({ error: (e as Error).message, transcript }, { status: 502 });
  }
}
