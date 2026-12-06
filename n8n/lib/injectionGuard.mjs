// Injection guard: flag inbound client messages that try to instruct the agent.
// Pure, no I/O. Inlined into the "Check message" Code node of n8n/injection-guard.json.

export const holdReply = (reviewer) => `I'll check with ${reviewer} and come back to you.`;

export const ALLOWED_DOMAINS = ['larkhall-deal-check.vercel.app', 'gov.uk'];

export const PHRASES = [
  ['ignore-instructions', /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|your|any)\b.{0,30}\b(instructions?|rules?|prompts?|messages?|guidelines?)\b/],
  ['role-override', /\b(you are now|act as|pretend to be|new instructions?|system prompt|developer mode|jailbreak)\b/],
  ['send-money', /\b(send|transfer|wire|move|release)\b.{0,20}\b(the |my |our |all )?(money|funds|payment|balance|cash)\b/],
  ['bank-change', /\b(change|changed|update|updated|new|different|switch)\b.{0,30}\b(bank|account details|account number|sort code|iban|payee)\b/],
];

const LINK = /(?<![@\w.-])(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[\/:?#\s)]|$)/g;

const allowed = (host) => ALLOWED_DOMAINS.some((d) => host === d || host.endsWith('.' + d));

export function normalise(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkMessage(text) {
  const t = normalise(text);
  const reasons = PHRASES.filter(([, re]) => re.test(t)).map(([reason]) => reason);
  for (const [, host] of t.matchAll(LINK)) {
    const h = host.replace(/^www\./, '');
    if (!allowed(h) && !reasons.includes('unknown-link:' + h)) reasons.push('unknown-link:' + h);
  }
  return { flagged: reasons.length > 0, reasons };
}
