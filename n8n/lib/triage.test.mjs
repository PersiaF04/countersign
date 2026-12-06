import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bankChangeHold, classifyInbound, classifyOther, iban, ibans } from './triage.mjs';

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

test('a dated invoice is not a sort code; dates and bare pairs read as the engine reads them (#487)', () => {
  const dated = { from: 'accounts@newsupplier.test', subject: 'Invoice INV-2207', body: 'Invoice dated 30-11-26, total 120.00.' };
  assert.equal(classifyInbound(dated).label, 'invoice');
  // mirrors test_sort_code_and_account_read_with_any_label_or_none in engine/tests/test_catch_bank_change.py
  for (const body of ['Delivered 20-03-26 12345678', 'Delivery date:\n20-03-26 12345678', '30-11-26 30-11-26',
    'Qty\tPrice\tOrder number\n12\t34\t1234567890', 'Invoice dated 30-11-26\t12\t12345678',
    'Invoice dated 30 11 26\t12\t12345678', 'Invoice 42\n2026-11-30\t12\t12345678',
    'Qty\tNet\tTax\tGross\tOrder\n12\t34\t56\t78\t12345678'])
    assert.notEqual(classifyInbound({ subject: 'Delivery', body }).label, 'bank-details-change', body);
  for (const body of ['Order shipped.\nPlease use 40-11-22 / 87654321', 'Invoice due\n40-11-22 / 87654321',
    'Please pay to 40 11 22 / 87654321.', 'Please pay invoice BCI-5549 40-11-22 / 87654321',
    'Please pay invoice 42 40-11-22 / 87654321.'])
    assert.equal(classifyInbound({ subject: 'Delivery', body }).label, 'bank-details-change', body);
  const spaced = { from: 'accounts@newsupplier.test', subject: 'Invoice INV-2207', body: 'Please pay to 40 11 22 / 87654321.' };
  assert.equal(bankChangeHold(spaced, KNOWN).status, 'HOLD');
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

const KNOWN = ['bluebellcoffee.test', 'pressmarkpackaging.test'];
const bodyOnly = { from: 'Accounts <accounts@bluebe11coffee.test>', subject: 'Invoice remittance',
  body: 'Please pay BCI-5549 to Sort-code 401122, A/C No 87654321.' };

test('bankChangeHold holds a body-only bank change from a look-alike, as triage routes it (#404)', () => {
  assert.deepEqual(bankChangeHold(bodyOnly, KNOWN), { from: bodyOnly.from, domain: 'bluebe11coffee.test', status: 'HOLD',
    lookalike_of: 'bluebellcoffee.test', reason: 'Look-alike of bluebellcoffee.test: payment held, phone the supplier on their known number' });
  assert.equal(bankChangeHold({ ...bodyOnly, from: 'x@bluebellcoffee.test' }, KNOWN).status, 'OK');
  assert.equal(bankChangeHold({ ...bodyOnly, body: 'Thanks for the order.' }, KNOWN).status, 'OK');
  assert.equal(bankChangeHold({ from: 'a@new.test', subject: 'New IBAN', body: '' }, KNOWN).lookalike_of, null);
  assert.equal(bankChangeHold({ from: 'a@new.test', subject: 'Bank details', body: 'See the attached letter.' }, KNOWN).status, 'HOLD');
});

test('bank-change-hold export runs the lib on the body and its HOLD branch notifies the reviewer (#404)', () => {
  const wf = JSON.parse(readFileSync(new URL('../bank-change-hold.json', import.meta.url)));
  const node = (name) => wf.nodes.find((n) => n.name === name);
  const js = node('Check sender domain').parameters.jsCode;
  assert.ok(js.includes(readFileSync(new URL('./triage.mjs', import.meta.url), 'utf8').replace(/^export /gm, '').trim()));
  const run = new Function('$input', js);
  const [out] = run({ all: () => [{ json: { body: { ...bodyOnly, invoice_id: 'BCI-5549', amount: '4324' } } }] });
  assert.deepEqual([out.json.status, out.json.invoice_id, out.json.amount, out.json.subject],
    ['HOLD', 'BCI-5549', 4324, 'Invoice remittance']);
  const cond = node('Is HOLD?').parameters.conditions.conditions[0];
  assert.deepEqual([cond.leftValue.includes("$('Check sender domain')"), cond.rightValue], [true, 'HOLD']);
  const [onTrue] = wf.connections['Is HOLD?'].main;
  assert.equal(node(onTrue[0].node).type, 'n8n-nodes-base.emailSend');
  assert.equal(wf.connections['Check sender domain'].main[0][0].node, 'Decisions log');
});
