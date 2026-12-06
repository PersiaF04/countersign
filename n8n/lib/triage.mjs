export const LABELS = ['bank-details-change', 'invoice', 'statement', 'other'];

const BANK_PHRASES = [
  /\b(new|updated?|chang(e|ed|ing)|amended)\s+(our\s+)?(bank|banking|account|payment)\s*(details|account|information|info)?\b/i,
  /\bbank(ing)?\s+(details|account)\s+(have|has)?\s*(now\s+)?(changed|been\s+updated|updated|moved)\b/i,
  /\b(moved|switched|changed)\s+banks?\b/i,
  // Labels as engine/catches/bank_change.py reads them: "Sort-code", "A/C No", "Acc No".
  /\b(sort[\s-]*code|iban|(account|acct|acc)\s*(number|no\.?)|a\/c)(?![a-z])/i,
];
// A bare sort code counts only with its account number right after it, and not after a date word (#487), as BARE and
// NOT_BARE in engine/catches/bank_change.py read it: "30-11-26" alone is a date. Labelled ones are matched above.
// Nor may it start inside a date (DATE, _in_date there): "30-11-26\t12\t12345678" is a date, a quantity, an order.
const BARE = /\b\d\d[- \t]\d\d[- \t]\d\d(?:[ \t]*[/,;:][ \t]*|[ \t]+)\d{8}\b/g;
const NOT_BARE = /\b(?:date|dated|delivered|shipped|due|order|ref)(?:\s*:\s*|[^\w\n]{0,3})$/i;
const DATE = /\b(?:\d{4}-\d\d-\d\d|(\d\d?)([-/. ])(\d\d?)\2\d\d(?:\d\d)?)\b/g;
const inDate = (text, at) => (at >= 2 && /\d/.test(text[at - 2]) && text[at - 1] === text[at + 2])
  || [...text.matchAll(DATE)].some((d) => d.index < at && at < d.index + d[0].length
  && (!d[1] || (+d[1] >= 1 && +d[1] <= 31 && +d[3] >= 1 && +d[3] <= 12)));
const bareDetails = (text) => [...text.matchAll(BARE)]
  .some((m) => !NOT_BARE.test(text.slice(Math.max(0, m.index - 200), m.index)) && !inDate(text, m.index));
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g; // candidates; see iban()
// Per-country length (SWIFT IBAN registry), mirrored in engine/catches/bank_change.py.
const IBAN_LEN = Object.fromEntries((
  'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DK18 DO28 EE20 EG29 ES24 FI18 ' +
  'FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 ' +
  'LU20 LV21 MC27 MD24 ME22 MK19 MR27 MT31 MU30 NL18 NO15 PK24 PL28 PS29 PT25 QA29 RO24 RS22 SA24 SC31 SE24 SI19 ' +
  'SK24 SM27 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20').split(' ').map((c) => [c.slice(0, 2), Number(c.slice(2))]));
const STATEMENT = /\b(statement|stmt)\b/i;
const INVOICE = /\b(invoice|inv[-_\s]?\d+)/i;

// The country's IBAN length, if it passes mod-97, so a trailing "EUR" is not read as the last group.
export function iban(candidate) {
  const s = candidate.replace(/\s/g, '');
  const n = IBAN_LEN[s.slice(0, 2)] ?? 99;
  if (s.length < n) return null;
  const digits = [...(s.slice(4, n) + s.slice(0, 4))].map((c) => parseInt(c, 36)).join('');
  return [...digits].reduce((r, d) => (r * 10 + Number(d)) % 97, 0) === 1 ? s.slice(0, n) : null;
}

export const ibans = (text) => [...text.matchAll(IBAN)].map((m) => iban(m[0])).filter(Boolean);

const names = (attachments) =>
  (Array.isArray(attachments) ? attachments : [])
    .map((a) => (typeof a === 'string' ? a : a?.filename ?? a?.name ?? ''))
    .join(' ');

export function classifyInbound(msg = {}) {
  const words = `${msg.subject ?? ''}\n${msg.body ?? ''}`;
  const files = names(msg.attachments).replace(/[_.-]/g, ' ');
  if (BANK_PHRASES.some((re) => re.test(words)) || bareDetails(words) || ibans(words).length) {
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

const squash = (d) => d.toLowerCase().replace(/0/g, 'o').replace(/[^a-z]/g, '');
function editDistance(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}

// The hold's own subject rule from before #404, kept as a floor: "Bank details" with the details in an attachment.
const HOLD_SUBJECT = /bank\s*(details|account)|new\s*account|sort\s*code|iban/i;

// The bank-change hold (#404): a bank change, as classifyInbound reads subject and body (or a subject the hold always
// caught), from a sender outside the known supplier domains is held; a look-alike of a known domain says which one.
export function bankChangeHold(msg = {}, known = []) {
  const from = String(msg.from ?? '');
  const domain = (from.split('@')[1] ?? '').replace(/[>\s]/g, '').toLowerCase();
  const isKnown = known.includes(domain);
  const lookalikeOf = isKnown ? null : known.find((k) => squash(k) === squash(domain) || editDistance(k, domain) <= 2) ?? null;
  const asks = classifyInbound(msg).label === 'bank-details-change' || HOLD_SUBJECT.test(String(msg.subject ?? ''));
  const status = !isKnown && asks ? 'HOLD' : 'OK';
  const reason = status === 'OK' ? 'Sender is a known supplier or the email is not a bank change'
    : lookalikeOf ? `Look-alike of ${lookalikeOf}: payment held, phone the supplier on their known number`
    : 'Unknown sender asking to change bank details: payment held';
  return { from, domain, status, lookalike_of: lookalikeOf, reason };
}
