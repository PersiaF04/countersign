// Telegram and WhatsApp agent messages (#266). Reviewer and firm names are arguments, never literals.

export function readTelegram(m = {}) {
  const text = String(m.text || '').trim();
  const voiceId = (m.voice || m.audio || {}).file_id || '';
  const fileId = (m.document || {}).file_id || ((m.photo || []).slice(-1)[0] || {}).file_id || '';
  const asksDeal = /take it|steamline|deal|can i|^\/start/i.test(text) && !/[0-9]+ *(days|%)|month/i.test(text);
  const isCommand = /^\/(queue|case|held)\b/i.test(text);
  return { chatId: m.chat && m.chat.id, text, voiceId, fileId, isVoice: !!voiceId, hasDoc: !!fileId, isCommand, asksDeal, message: m };
}

// `sep` joins the parts: a blank line on Telegram, a space on WhatsApp.
export function dealReply(d, reviewer, sep = '\n\n') {
  const a = (d.alerts || [])[0];
  let msg = `${reviewer} agent (draft, ${reviewer} reviews before anything is final):${sep}${d.verdict.headline}.`;
  if (a) msg += `${sep}Also: ${a.title} ${a.amount ? a.amount.display + ' ' : ''}is on hold. ${a.action || ''}`;
  if (d.question_for_maya) msg += `${sep}One question: ${d.question_for_maya.text}`;
  return msg;
}

export const answerReply = (v, reviewer, sep = '\n\n') => v.answer
  ? `${v.answer}${sep}(${reviewer} will confirm before you reply to Steamline.)`
  : `I will check with ${reviewer} and come back to you.`;

export const voiceReply = (v, reviewer) =>
  (v.transcript ? `Heard: "${v.transcript}"\n\n` : '') + (v.answer || v.error || 'I could not hear that. Try typing it.') +
  `\n\n(Draft: ${reviewer} confirms before you reply to Steamline.)`;

export const voiceFile = (reviewer) => `${reviewer.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-agent.mp3`;

export const notSetUp = (reviewer, firm) => `This number is not set up for Larkhall. Ask ${reviewer} at ${firm}.`;
