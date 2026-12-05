// POST /api/voice: Maya asks a what-if out loud (multipart "audio") or typed (JSON {text}).
// Speech-to-text and text-to-speech are ElevenLabs; the answer is built only from the
// engine's scenario table in deal.json, never from a model.
import dealJson from "../../../public/data/deal.json";
import type { Deal, Scenario } from "../../../lib/deal";

const XI = "https://api.elevenlabs.io/v1";

const gbp = (p: number) =>
  (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function parseQuestion(q: string): { payment_days: number; roast_loss: number } {
  const t = q.toLowerCase();
  let payment_days = 60;
  if (/\b90\b|ninety|three months/.test(t)) payment_days = 90;
  else if (/\b30\b|thirty|a month|one month/.test(t)) payment_days = 30;
  else if (/\b60\b|sixty|two months/.test(t)) payment_days = 60;
  const pct = t.match(/(\d{1,2})\s*(%|percent|per cent)/);
  return { payment_days, roast_loss: pct ? Number(pct[1]) / 100 : 0.15 };
}

function answerFor(s: Scenario): string {
  const head = `If Steamline pays in ${s.payment_days} days with ${Math.round(s.roast_loss * 100)}% roast loss, your lowest balance is ${gbp(s.low_pence)} on ${day(s.low_date)}`;
  return s.extra_cash_pence > 0
    ? `${head}; you'd need ${gbp(s.extra_cash_pence)} extra to stay above your usual mid-month dip.`
    : `${head}; you wouldn't need any extra cash.`;
}

async function transcribe(audio: Blob, key: string): Promise<string> {
  const form = new FormData();
  form.append("model_id", "scribe_v1");
  form.append("file", audio, "question.webm");
  const res = await fetch(`${XI}/speech-to-text`, { method: "POST", headers: { "xi-api-key": key }, body: form });
  if (!res.ok) throw new Error(`speech-to-text ${res.status}`);
  return ((await res.json()) as { text?: string }).text ?? "";
}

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
    const want = parseQuestion(transcript);
    const scenario = (deal.scenarios ?? []).find(
      (s) => s.payment_days === want.payment_days && Math.abs(s.roast_loss - want.roast_loss) < 1e-9,
    );
    if (!scenario) {
      return Response.json({ voice: !!key, transcript, scenario: null, answer: "The engine has no scenario for that combination. Try 30, 60 or 90 days with 12, 15, 18 or 20% roast loss." });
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
