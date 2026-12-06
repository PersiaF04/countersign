// Countersigned to client: only an approved decision with signed text goes out.
// The text is passed through byte-for-byte (no trimming); edits, holds and rejects never deliver.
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
  return { deliver: true, text, case_id: caseOf(payload) };
}
