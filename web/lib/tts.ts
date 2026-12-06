// ElevenLabs text-to-speech shared by /api/voice and /api/voice-reply: text in, base64 mp3 out.
const XI = "https://api.elevenlabs.io/v1";

export async function speak(text: string, key: string): Promise<string> {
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
