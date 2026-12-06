import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateDecision } from './deliver.mjs';

// Synthetic decision payloads, shaped like web/app/api/decisions POST bodies.
const signed = 'Hi Maya, yes you can take it. Fiona';

test('approve with signed text delivers the exact text to the client\'s own chat', () => {
  const out = gateDecision({ action: 'approve', text: ` ${signed}\n`, item: 'case:steamline', client_id: 'larkhall', chat_id: '-1001234' });
  assert.deepEqual(out, { deliver: true, text: ` ${signed}\n`, chat_id: '-1001234', case_id: 'steamline' });
  assert.equal(gateDecision({ action: 'approve', text: signed, case_id: 'c1', chat_id: 42 }).chat_id, '42');
  assert.equal(gateDecision({ action: 'approve', text: signed, case_id: 'c1', chat_id: '@larkhall_desk' }).case_id, 'c1');
  assert.equal(gateDecision({ action: 'approve', text: signed, chat_id: '@dogs' }).chat_id, '@dogs'); // 4-character collectible handle
});

test('approve without a real client chat does not deliver (#570)', () => {
  for (const chat_id of [undefined, '', 'TEST_CLIENT_CHAT_ID', '12a', '@ab']) {
    assert.deepEqual(gateDecision({ action: 'approve', text: signed, case_id: 'c1', chat_id }), { deliver: false, reason: 'no client chat' });
  }
});

test('approve with empty text does not deliver', () => {
  assert.equal(gateDecision({ action: 'approve', text: '', case_id: 'c1', chat_id: '1' }).deliver, false);
  assert.equal(gateDecision({ action: 'approve', text: '  \n', case_id: 'c1', chat_id: '1' }).deliver, false);
});

test('hold, edit and reject do not deliver', () => {
  for (const action of ['hold', 'edit', 'reject', undefined]) {
    const out = gateDecision({ action, text: signed, case_id: 'c1', chat_id: '1' });
    assert.equal(out.deliver, false);
    assert.match(out.reason, /not approve/);
  }
});

test('missing text does not deliver', () => {
  assert.deepEqual(gateDecision({ action: 'approve', case_id: 'c1', chat_id: '1' }), { deliver: false, reason: 'no signed text' });
  assert.equal(gateDecision(null).deliver, false);
});
