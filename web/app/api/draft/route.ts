// POST /api/draft: draft the reviewer's WhatsApp reply to Maya (or check a human-edited one),
// then reject it if any £ amount or date does not match a computed figure in deal.json.
import { guard } from "../../../lib/auth/guard";
import dealJson from "../../../public/data/deal.json";
import replayJson from "../../../public/data/replay/draft.json";
import { checkDraft } from "../../../lib/figureCheck";
import type { Case } from "../../../lib/cases";
import { loadedCase as caseById } from "../cases/caseJson";
import { REVIEWER, REVIEWER_FIRST } from "../../../lib/firm";
import type { Alert, Deal } from "../../../lib/deal";


function prompt(deal: Deal): string {
  const figures = [...deal.figures, ...deal.verdict.figures, ...deal.alerts.flatMap((a) => (a.amount ? [a.amount] : []))]
    .map((f) => `- ${f.label}: ${f.display}`)
    .join("\n");
  return [
    `Write ${REVIEWER_FIRST}'s short WhatsApp reply (under 90 words) to Maya, owner of Larkhall, about the Steamline offer.`,
    `Verdict: ${deal.verdict.answer}. Say yes only with these conditions: ${deal.verdict.conditions.join("; ")}.`,
    `Explain the Bluebell hold: ${deal.alerts.map((a) => `${a.title}: ${a.detail} Action: ${a.action ?? ""}`).join(" ")}`,
    `Ask exactly one question: ${deal.question_for_maya?.text ?? ""}`,
    `Offer: starts ${deal.offer.start}, reply by ${deal.offer.reply_by}. Lowest balance ${deal.series.low_point.date}.`,
    "Use ONLY these figures, written exactly as shown; no other £ amounts or dates:",
    figures,
    "Return only the message text.",
  ].join("\n");
}

function catchPrompt(kase: Case, alert: Alert): string {
  const first = kase.client.contact.split(" ")[0];
  const figs = [...kase.figures, ...(alert.amount ? [alert.amount] : [])].map((f) => `- ${f.label}: ${f.display}`).join("\n");
  return [
    `Write ${REVIEWER}'s short message (under 80 words) to ${first} (${kase.client.name}) flagging an unasked catch.`,
    `Catch: ${alert.title}. ${alert.detail}`,
    alert.action ? `Action: ${alert.action}` : "",
    alert.rule ? `UK rule: ${alert.rule.name}` : "",
    "Use ONLY these figures, written exactly as shown; no other £ amounts or dates:",
    figs,
    "Return only the message text.",
  ].filter(Boolean).join("\n");
}

function catchReplay(kase: Case, alert: Alert): string {
  const first = kase.client.contact.split(" ")[0];
  const amt = alert.amount && !alert.title.includes(alert.amount.display) ? ` (${alert.amount.display})` : "";
  return [
    `Hi ${first}, quick heads-up while reviewing your books: ${alert.title}${amt}.`,
    alert.action ? `${alert.action}.` : "",
    alert.rule ? `Rule: ${alert.rule.name}.` : "",
    REVIEWER,
  ].filter(Boolean).join(" ");
}

async function draftWithClaude(content: string, key: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 2000, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  return data.content.filter((c) => c.type === "text").map((c) => c.text).join("").trim();
}

export async function POST(req: Request): Promise<Response> {
  const who = guard(req, undefined, true);
  if (who instanceof Response) return who;
  // Always check against the server's case data; client-supplied figures would let anything pass.
  const body = (await req.json().catch(() => ({}))) as { draft?: string; case_id?: string; alert_id?: string };
  const kase = body.case_id ? caseById(body.case_id) : undefined;
  const alert = body.alert_id ? kase?.alerts.find((a) => a.id === body.alert_id) : undefined;
  if ((body.case_id || body.alert_id) && (!kase || !alert))
    return Response.json({ status: "error", error: "unknown case or alert" }, { status: 404 });
  const target = (kase ? kase.raw : dealJson) as unknown as Deal;

  let draft: string;
  let replayed = false;
  let replayReason: string | undefined;
  if (typeof body.draft === "string") {
    draft = body.draft;
  } else {
    const key = process.env.ANTHROPIC_API_KEY;
    const content = alert && kase ? catchPrompt(kase, alert) : prompt(target);
    draft = key
      ? await draftWithClaude(content, key).catch((e: Error) => {
          // Public response: status code only, never the raw error (it can echo the key).
          const status = /^Anthropic API \d+/.exec(e.message)?.[0];
          replayReason = e.name === "TimeoutError" ? "model call timed out" : `model call failed${status ? ` (${status})` : ""}`;
          return "";
        })
      : "";
    if (!key) replayReason = "no API key";
    if (!draft) {
      draft = alert && kase ? catchReplay(kase, alert) : replayJson.draft;
      replayed = true;
      replayReason ??= "model returned no text";
    }
  }
  const extra = replayed ? { replayed, source: alert ? "catch-template" : "replay/draft.json", replay_reason: replayReason } : { replayed };

  let check: ReturnType<typeof checkDraft>;
  try {
    check = checkDraft(draft, target);
  } catch (err) {
    return Response.json({ status: "error", error: `bad deal payload: ${String(err)}` }, { status: 400 });
  }
  if (!check.ok) return Response.json({ status: "rejected", unmatched: check.unmatched, draft, ...extra });
  return Response.json({ status: "ok", draft, matched: check.matched, ...extra });
}
