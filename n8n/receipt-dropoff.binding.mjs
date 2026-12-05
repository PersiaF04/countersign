// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "matchReceipt": {
    module: "lib/receiptMatch.mjs",
    adapter: `
// Synthetic fallback = the missing items in receipts.json, used if the placeholder URL is not wired.
const FALLBACK = [
  { id: 'q2', date: '2026-10-03', pence: 8400 }, { id: 'q5', date: '2026-10-16', pence: 8280 },
  { id: 'q6', date: '2026-11-11', pence: 14400 }, { id: 'q7', date: '2026-11-18', pence: 9240 },
];
const body = $input.first().json;
const missing = Array.isArray(body.items) ? body.items.filter((i) => i.status === 'missing') : FALLBACK;
const read = $('Model read (narrow, checked — needs key)').first().json;
const raw = read.content && read.content[0] ? read.content[0].text : read;
const parsed = parseReceiptFields(raw);
const hit = parsed ? matchReceipt(parsed, missing) : null;
const matched = !!hit && hit !== 'ambiguous';
const reason = !parsed ? 'could not read amount and date' : hit === 'ambiguous' ? 'more than one missing receipt fits' : matched ? '' : 'no missing receipt with that exact amount within 3 days';
const pounds = parsed ? '£' + Math.floor(parsed.amount_pence / 100) + '.' + String(parsed.amount_pence % 100).padStart(2, '0') : '';
return [{ json: { matched, reason, parsed, receipt_id: matched ? hit.id : null, pounds, date: parsed ? parsed.date : null } }];
`,
  },
};
