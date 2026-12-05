export const LABELS = ['bank-details-change', 'invoice', 'statement', 'other'];

const BANK_PHRASES = [
  /\b(new|updated?|chang(e|ed|ing)|amended)\s+(our\s+)?(bank|banking|account|payment)\s*(details|account|information|info)?\b/i,
  /\bbank(ing)?\s+(details|account)\s+(have|has)?\s*(now\s+)?(changed|been\s+updated|updated|moved)\b/i,
  /\b(sort\s*code|iban|account\s+(number|no\.?))\b/i,
];
const SORT_CODE = /\b\d{2}[-\s]\d{2}[-\s]\d{2}\b/;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/;
const STATEMENT = /\b(statement|stmt)\b/i;
const INVOICE = /\b(invoice|inv[-_\s]?\d+)/i;

const names = (attachments) =>
  (Array.isArray(attachments) ? attachments : [])
    .map((a) => (typeof a === 'string' ? a : a?.filename ?? a?.name ?? ''))
    .join(' ');

export function classifyInbound(msg = {}) {
  const words = `${msg.subject ?? ''}\n${msg.body ?? ''}`;
  const files = names(msg.attachments).replace(/[_.-]/g, ' ');
  if (BANK_PHRASES.some((re) => re.test(words)) || SORT_CODE.test(words) || IBAN.test(words)) {
    return { label: 'bank-details-change', via: 'rules' };
  }
  if (STATEMENT.test(words) || STATEMENT.test(files)) return { label: 'statement', via: 'rules' };
  if (INVOICE.test(words) || INVOICE.test(files)) return { label: 'invoice', via: 'rules' };
  return { label: 'other', via: 'rules' };
}

export function classifyOther(modelOut) {
  const text = typeof modelOut === 'string' ? modelOut
    : modelOut?.content?.[0]?.text ?? modelOut?.label ?? '';
  const label = String(text).trim().toLowerCase().replace(/^["'`]+|["'`.]+$/g, '');
  return { label: LABELS.includes(label) ? label : 'other', via: 'model' };
}
