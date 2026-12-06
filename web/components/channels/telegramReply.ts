// The reply Maya gets when she asks the Telegram bot about the deal. Mirrors the
// "Build reply" code node in n8n/telegram-agent.json; keep the two in step.
import { TELEGRAM_BOT_URL } from "../../lib/firm";

type DealLike = {
  verdict: { headline: string };
  alerts?: { title: string; amount?: { display: string }; action?: string }[];
  question_for_maya?: { text: string };
};

export const BOT_URL = TELEGRAM_BOT_URL;

export function buildDealReply(d: DealLike): string {
  const a = (d.alerts || [])[0];
  let msg = "Review agent (draft, reviewer confirms before anything is final):\n\n" + d.verdict.headline + ".";
  if (a) msg += "\n\nAlso: " + a.title + " " + (a.amount ? a.amount.display + " " : "") + "is on hold. " + (a.action || "");
  if (d.question_for_maya) msg += "\n\nOne question: " + d.question_for_maya.text;
  return msg;
}
