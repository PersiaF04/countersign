// POST /api/voice: Maya asks a what-if out loud (multipart "audio") or typed (JSON {text}).
// Speech-to-text and text-to-speech are ElevenLabs; the answer is built only from the
// engine's scenario table in deal.json, never from a model. With a case_id (JSON or form field)
// it is the pocket FD instead: the case's checked answer and the rule that changed it (#220).
import { guard } from "../../../lib/auth/guard";
import dealJson from "../../../public/data/deal.json";
import type { Deal } from "../../../lib/deal";
import { loadedCase as caseById } from "../cases/caseJson";
import { pocketAnswer } from "../../../lib/pocketFd";
import { answerFor, findScenario, NO_SCENARIO } from "../../../lib/scenario";
import { transcribe } from "../../../lib/stt";
import { speak } from "../../../lib/tts";

async function spoken(answer: string, key: string | undefined) {
  if (!key) return { voice: false };
  let detail = "";
  const audio = await speak(answer, key).catch((e: Error) => { detail = e.message; console.error("tts", e.message); return null; });
  return audio ? { voice: true, audio } : { voice: false, error: "Spoken answer unavailable (ElevenLabs refused text-to-speech); showing text.", detail };
}

export async function POST(req: Request) {
  const who = guard(req, undefined, true);
  if (who instanceof Response) return who;
  const key = process.env.ELEVENLABS_API_KEY;
  const deal = dealJson as unknown as Deal;
  let transcript = "";
  let caseId = "";
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      caseId = String(form.get("case_id") ?? "");
      if (!(audio instanceof Blob)) return Response.json({ error: "no audio" }, { status: 400 });
      if (!key) return Response.json({ voice: false, error: "Voice off: no ElevenLabs key. Type the question instead." });
      transcript = await transcribe(audio, key);
    } else {
      const body = (await req.json()) as { text?: string; case_id?: string };
      transcript = String(body.text ?? "");
      caseId = String(body.case_id ?? "");
    }
    if (caseId) {
      const c = caseById(caseId);
      if (!c) return Response.json({ error: "Unknown case_id." }, { status: 404 });
      const { text, rule, figures } = pocketAnswer(c);
      const shown = figures.map(({ id, label, display, sources }) => ({ id, label, display, source: sources?.[0] }));
      return Response.json({ transcript, case_id: c.id, answer: text, rule, figures: shown, built_by: "engine", countersigned: false, ...(await spoken(text, key)) });
    }
    const scenario = findScenario(deal, transcript);
    if (!scenario) {
      return Response.json({ voice: !!key, transcript, scenario: null, answer: NO_SCENARIO });
    }
    const answer = answerFor(scenario);
    return Response.json({ transcript, scenario, answer, ...(await spoken(answer, key)) });
  } catch (e) {
    return Response.json({ error: (e as Error).message, transcript }, { status: 502 });
  }
}
