// The reply Maya gets when she asks the Telegram bot about the deal. Mirrors the
// "Build reply" code node in n8n/telegram-agent.json; keep the two in step.
type DealLike = {
  verdict: { headline: string };
  alerts?: { title: string; amount?: { display: string }; action?: string }[];
  question_for_maya?: { text: string };
};

export const BOT_URL = "https://t.me/larkhall_fiona_bot";

export function buildDealReply(d: DealLike): string {
  const a = (d.alerts || [])[0];
  let msg = "Review agent (draft, reviewer confirms before anything is final):\n\n" + d.verdict.headline + ".";
  if (a) msg += "\n\nAlso: " + a.title + " " + (a.amount ? a.amount.display + " " : "") + "is on hold. " + (a.action || "");
  if (d.question_for_maya) msg += "\n\nOne question: " + d.question_for_maya.text;
  return msg;
}
