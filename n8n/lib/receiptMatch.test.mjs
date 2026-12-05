import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceiptFields, matchReceipt } from './receiptMatch.mjs';

// Synthetic missing receipts, shaped like web/public/data/receipts.json items.
const missing = [
  { id: 'q2', date: '2026-10-03', amount: { pence: 8400 } },
  { id: 'q5', date: '2026-10-16', amount: { pence: 8280 } },
  { id: 'q6', date: '2026-11-11', amount: { pence: 14400 } },
];

test('parseReceiptFields accepts a checked model read', () => {
  assert.deepEqual(parseReceiptFields('```json\n{"amount_pence": 8400, "date": "2026-10-04"}\n```'),
    { amount_pence: 8400, date: '2026-10-04' });
  assert.deepEqual(parseReceiptFields({ amount_pence: 14400, date: '2026-11-11' }),
    { amount_pence: 14400, date: '2026-11-11' });
});

test('parseReceiptFields rejects anything unchecked', () => {
  assert.equal(parseReceiptFields('no json here'), null);
  assert.equal(parseReceiptFields({ amount_pence: 84.0001, date: '2026-10-04' }), null);
  assert.equal(parseReceiptFields({ amount_pence: '8400', date: '2026-10-04' }), null);
  assert.equal(parseReceiptFields({ amount_pence: 8400, date: '2026-02-30' }), null);
  assert.equal(parseReceiptFields({ amount_pence: -1, date: '2026-10-04' }), null);
});

test('exact pence within 3 days matches', () => {
  assert.equal(matchReceipt({ amount_pence: 8400, date: '2026-10-06' }, missing).id, 'q2');
  assert.equal(matchReceipt({ amount_pence: 8280, date: '2026-10-13' }, missing).id, 'q5');
});

test('pence mismatch does not match', () => {
  assert.equal(matchReceipt({ amount_pence: 8401, date: '2026-10-03' }, missing), null);
});

test('more than 3 days apart does not match', () => {
  assert.equal(matchReceipt({ amount_pence: 8400, date: '2026-10-07' }, missing), null);
});

test('two same-pence missing receipts are ambiguous (ask Fiona)', () => {
  const twins = [...missing, { id: 'q9', date: '2026-10-05', pence: 8400 }];
  assert.equal(matchReceipt({ amount_pence: 8400, date: '2026-10-04' }, twins), 'ambiguous');
});
