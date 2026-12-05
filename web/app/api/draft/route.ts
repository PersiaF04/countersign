// POST /api/draft: draft Fiona's WhatsApp reply to Maya (or check a human-edited one),
// then reject it if any £ amount or date does not match a computed figure in deal.json.
import dealJson from "../../../public/data/deal.json";
import replayJson from "../../../public/data/replay/draft.json";
import { checkDraft } from "../../../lib/figureCheck";
import type { Deal } from "../../../lib/deal";


function prompt(deal: Deal): string {
  const figures = [...deal.figures, ...deal.verdict.figures, ...deal.alerts.flatMap((a) => (a.amount ? [a.amount] : []))]
    .map((f) => `- ${f.label}: ${f.display}`)
    .join("\n");
  return [
    "Write Fiona's short WhatsApp reply (under 90 words) to Maya, owner of Larkhall, about the Steamline offer.",
    `Verdict: ${deal.verdict.answer}. Say yes only with these conditions: ${deal.verdict.conditions.join("; ")}.`,
    `Explain the Bluebell hold: ${deal.alerts.map((a) => `${a.title}: ${a.detail} Action: ${a.action ?? ""}`).join(" ")}`,
    `Ask exactly one question: ${deal.question_for_maya?.text ?? ""}`,
    `Offer: starts ${deal.offer.start}, reply by ${deal.offer.reply_by}. Lowest balance ${deal.series.low_point.date}.`,
    "Use ONLY these figures, written exactly as shown; no other £ amounts or dates:",
    figures,
    "Return only the message text.",
  ].join("\n");
}

async function draftWithClaude(deal: Deal, key: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 2000, messages: [{ role: "user", content: prompt(deal) }] }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  return data.content.filter((c) => c.type === "text").map((c) => c.text).join("").trim();
}

export async function POST(req: Request): Promise<Response> {
  // Always check against the server's deal.json; a client-supplied deal would let any figure pass.
  const body = (await req.json().catch(() => ({}))) as { draft?: string };
  const deal = dealJson as unknown as Deal;

  let draft: string;
  let replayed = false;
  let replayReason: string | undefined;
  if (typeof body.draft === "string") {
    draft = body.draft;
  } else {
    const key = process.env.ANTHROPIC_API_KEY;
    draft = key
      ? await draftWithClaude(deal, key).catch((e: Error) => {
          // Public response: status code only, never the raw error (it can echo the key).
          const status = /^Anthropic API \d+/.exec(e.message)?.[0];
          replayReason = e.name === "TimeoutError" ? "model call timed out" : `model call failed${status ? ` (${status})` : ""}`;
          return "";
        })
      : "";
    if (!key) replayReason = "no API key";
    if (!draft) {
      draft = replayJson.draft;
      replayed = true;
      replayReason ??= "model returned no text";
    }
  }
  const extra = replayed ? { replayed, source: "replay/draft.json", replay_reason: replayReason } : { replayed };

  let check: ReturnType<typeof checkDraft>;
  try {
    check = checkDraft(draft, deal);
  } catch (err) {
    return Response.json({ status: "error", error: `bad deal payload: ${String(err)}` }, { status: 400 });
  }
  if (!check.ok) return Response.json({ status: "rejected", unmatched: check.unmatched, draft, ...extra });
  return Response.json({ status: "ok", draft, matched: check.matched, ...extra });
}
