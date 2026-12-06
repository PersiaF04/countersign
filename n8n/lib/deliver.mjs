// Countersigned to client: only an approved decision with signed text goes out.
// The text is passed through byte-for-byte (no trimming); edits, holds and rejects never deliver.
// It goes to the client's own chat from the payload (#570); without a chat id nothing is sent.
const CHAT_ID = /^(?:-?\d+|@[A-Za-z]\w{3,})$/;
const caseOf = (p) => {
  if (typeof p.case_id === 'string' && p.case_id) return p.case_id;
  const m = /^(?:case|question):(.+)$/.exec(String(p.item ?? ''));
  return m ? m[1] : null;
};

export function gateDecision(payload) {
  if (!payload || typeof payload !== 'object') return { deliver: false, reason: 'no decision payload' };
  if (payload.action !== 'approve') return { deliver: false, reason: `action "${payload.action ?? ''}" is not approve` };
  const { text } = payload;
  if (typeof text !== 'string') return { deliver: false, reason: 'no signed text' };
  if (!text.trim()) return { deliver: false, reason: 'signed text is empty' };
  const chat_id = String(payload.chat_id ?? '').trim();
  if (!CHAT_ID.test(chat_id)) return { deliver: false, reason: 'no client chat' };
  return { deliver: true, text, chat_id, case_id: caseOf(payload) };
}
