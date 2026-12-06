import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyInbound, classifyOther, iban, ibans } from './triage.mjs';

test('phish-style bank-details email goes to the bank-change check via rules', () => {
  const msg = {
    from: 'accounts@bluebe11coffee.test',
    subject: 'Urgent: updated payment details',
    body: 'Please note our bank has changed. New sort code 20-45-77, account 41234567. Pay today.',
    attachments: [],
  };
  assert.deepEqual(classifyInbound(msg), { label: 'bank-details-change', via: 'rules' });
});

test('IBAN alone is enough to flag a bank-details change', () => {
  const msg = { subject: 'Remittance', body: 'Send to GB33 BUKB 2020 1555 5555 55' };
  assert.equal(classifyInbound(msg).label, 'bank-details-change');
});

test('details written as Sort-code, A/C No, undashed or bare go to the bank-change check', () => { // #375
  for (const body of ['We have moved banks. Sort-code: 40-11-22 A/C No: 87654321.',
    'Please pay future invoices to sort code 401122, account 87654321.', 'From today please use: 40-11-22 / 87654321.',
    'Our new Acc No. is 87654321.', 'We have switched banks.']) {
    assert.equal(classifyInbound({ subject: 'Payment', body }).label, 'bank-details-change', body);
  }
});

test('IBAN stops at the checksum, not a following currency code', () => { // mirrors engine test_catch_bank_change
  assert.deepEqual(ibans('Pay BE68 5390 0754 7034 EUR today'), ['BE68539007547034']);
  assert.deepEqual(ibans('IBAN: DE89370400440532013000 EUR 1,200'), ['DE89370400440532013000']);
  assert.equal(iban('GB33BUKB20201555555556'), null);
  assert.deepEqual(ibans('Ref AB12 CDEF GHIJ KLMN'), []);
  assert.equal(classifyInbound({ subject: 'Order', body: 'Ref GB12 CDEF GHIJ KLMN OPQR ST' }).label, 'other');
});

test('invoice PDF is an invoice', () => {
  const msg = {
    from: 'accounts@bluebellcoffee.test',
    subject: 'November',
    body: 'Please find attached.',
    attachments: [{ filename: 'BCI-5549_invoice.pdf' }],
  };
  assert.deepEqual(classifyInbound(msg), { label: 'invoice', via: 'rules' });
});

test('statement of account is a statement, even when it lists invoices', () => {
  const msg = { subject: 'Statement of account', body: 'Invoices LCR-1218, LCR-1224 outstanding.' };
  assert.equal(classifyInbound(msg).label, 'statement');
});

test('newsletter is other', () => {
  const msg = { subject: 'Roaster news: December cupping calendar', body: 'New single origins and events.', attachments: ['cupping.png'] };
  assert.deepEqual(classifyInbound(msg), { label: 'other', via: 'rules' });
});

test('model output is clamped to the four labels', () => {
  assert.deepEqual(classifyOther('I think this is probably a refund request'), { label: 'other', via: 'model' });
  assert.equal(classifyOther({ content: [{ text: 'garbage{"label":"pay now"}' }] }).label, 'other');
  assert.equal(classifyOther(undefined).label, 'other');
  assert.equal(classifyOther(' Invoice. ').label, 'invoice');
  assert.equal(classifyOther({ content: [{ type: 'text', text: 'statement' }] }).label, 'statement');
});

test('workflow export is inactive and its Code nodes inline the lib', () => {
  const wf = JSON.parse(readFileSync(new URL('../inbox-triage.json', import.meta.url)));
  assert.equal(wf.active, false);
  const code = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.code').map((n) => n.parameters.jsCode).join('\n');
  const lib = readFileSync(new URL('./triage.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');
  assert.ok(code.includes(lib), 'Code nodes are out of sync with n8n/lib/triage.mjs');
});
