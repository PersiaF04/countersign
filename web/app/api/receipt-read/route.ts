import { guard, recordAudit } from "../../../lib/auth/guard";

// POST /api/receipt-read: a narrow, checked model read of a receipt photo or PDF.
// The n8n receipt drop-off workflow sends the file as multipart `file`; the model
// is asked only for {amount_pence, date} and the answer is validated in code —
// matching against missing receipts happens downstream, never in the model.
// No recorded figures: a replayed read must never match a real missing receipt.

const MAX_BYTES = 10 * 1024 * 1024;
const INSTRUCTION =
  'Return only JSON {"amount_pence": integer total in pence, "date": "YYYY-MM-DD"}. No other fields.';

function checkRead(raw: unknown): { amount_pence: number; date: string } | null {
  let obj = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  if (!obj || typeof obj !== "object") return null;
  const { amount_pence, date } = obj as { amount_pence?: unknown; date?: unknown };
  if (!Number.isSafeInteger(amount_pence) || (amount_pence as number) <= 0) return null;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return null;
  return { amount_pence: amount_pence as number, date };
}

async function readWithClaude(file: Blob, key: string): Promise<string> {
  const media = file.type || "image/jpeg";
  const block =
    media === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: media, data: "" } }
      : { type: "image", source: { type: "base64", media_type: media, data: "" } };
  block.source.data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5",
      max_tokens: 200,
      messages: [{ role: "user", content: [block, { type: "text", text: INSTRUCTION }] }],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  return data.content.filter((c) => c.type === "text").map((c) => c.text).join("").trim();
}

export async function POST(req: Request): Promise<Response> {
  const who = guard(req, "upload");
  if (who instanceof Response) return who;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: "Expected a multipart 'file' field with the receipt photo or PDF." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: `Receipt too large: ${file.size} bytes, cap is 10 MB.` }, { status: 413 });
  }
  recordAudit(who, "upload", file instanceof File && file.name ? file.name : "receipt", `${file.size} bytes`);

  const key = process.env.ANTHROPIC_API_KEY;
  let replayReason: string | undefined;
  let read = key
    ? checkRead(
        await readWithClaude(file, key).catch((e: Error) => {
          const status = /^Anthropic API \d+/.exec(e.message)?.[0];
          replayReason = e.name === "TimeoutError" ? "model call timed out" : `model call failed${status ? ` (${status})` : ""}`;
          return "";
        }),
      )
    : null;
  if (!key) replayReason = "no API key";

  if (!read) {
    return Response.json({
      amount_pence: null,
      date: null,
      replayed: true,
      replay_reason: replayReason ?? "model returned no usable read",
    });
  }
  return Response.json({ ...read, replayed: false });
}
