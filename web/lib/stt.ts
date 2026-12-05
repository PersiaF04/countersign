// ElevenLabs speech-to-text, shared by /api/voice and /api/whatsapp.
export async function transcribe(audio: Blob, key: string, filename = "question.webm"): Promise<string> {
  const form = new FormData();
  form.append("model_id", "scribe_v1");
  form.append("file", audio, filename);
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key }, body: form });
  if (!res.ok) throw new Error(`speech-to-text ${res.status}`);
  return ((await res.json()) as { text?: string }).text ?? "";
}
