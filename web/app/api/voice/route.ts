// POST /api/voice: Maya asks a what-if out loud (multipart "audio") or typed (JSON {text}).
// Speech-to-text and text-to-speech are ElevenLabs; the answer is built only from the
// engine's scenario table in deal.json, never from a model.
import dealJson from "../../../public/data/deal.json";
import type { Deal } from "../../../lib/deal";
import { answerFor, findScenario, NO_SCENARIO } from "../../../lib/scenario";
import { transcribe } from "../../../lib/stt";

const XI = "https://api.elevenlabs.io/v1";

async function speak(text: string, key: string): Promise<string> {
  let voice = process.env.ELEVENLABS_VOICE_ID;
  if (!voice) {
    // Use the first voice this account owns; preset IDs are not available to every account.
    const list = await fetch(`${XI}/voices`, { headers: { "xi-api-key": key } });
    const voices = list.ok ? ((await list.json()) as { voices?: { voice_id: string }[] }).voices ?? [] : [];
    voice = voices[0]?.voice_id ?? "21m00Tcm4TlvDq8Ikofo";
  }
  const res = await fetch(`${XI}/text-to-speech/${voice}`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
  });
  if (!res.ok) throw new Error(`text-to-speech ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer()).toString("base64");
}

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
