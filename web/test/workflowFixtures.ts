// Synthetic fixtures for workflow tests. The capture server (test/webhookCapture.mjs) is test-only.
export const WEBHOOK_PORT = Number(process.env.WEBHOOK_PORT ?? 4100);
export const CAPTURE_ORIGIN = `http://127.0.0.1:${WEBHOOK_PORT}`;
export const DECISION_WEBHOOK_URL = `${CAPTURE_ORIGIN}/decisions`;
export const HOLD_WEBHOOK_URL = `${CAPTURE_ORIGIN}/hold`;

// A synthetic reply Fiona might sign; never sent to a client.
export const SIGNED_REPLY = "Maya, yes with conditions: ask Steamline for 30-day terms before you sign. Fiona";

export interface Captured { path: string; body: Record<string, unknown> | null }

export async function readCaptured(): Promise<Captured[]> {
  const res = await fetch(`${CAPTURE_ORIGIN}/__captured`);
  if (!res.ok) throw new Error(`capture read ${res.status}`);
  return (await res.json()) as Captured[];
}

export async function resetCaptured(): Promise<void> {
  const res = await fetch(`${CAPTURE_ORIGIN}/__reset`, { method: "POST" });
  if (!res.ok) throw new Error(`capture reset ${res.status}`);
}
