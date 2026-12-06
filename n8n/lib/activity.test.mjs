import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRow, SOURCE } from './activity.mjs';

const now = '2026-12-06T09:00:00.000Z';

test('known kinds pass through with their own time', () => {
  assert.deepEqual(toRow({ kind: 'decision', text: 'Approved Steamline reply', at: '2026-12-05T10:00:00Z' }, now),
    { kind: 'decision', text: 'Approved Steamline reply', at: '2026-12-05T10:00:00Z', source: SOURCE });
});

test('unknown or missing kinds clamp to note', () => {
  assert.equal(toRow({ kind: 'drop table', text: 'x' }, now).kind, 'note');
  assert.equal(toRow({ text: 'x' }, now).kind, 'note');
  assert.equal(toRow(null, now).kind, 'note');
});

test('missing or unreadable at defaults to the adapter $now', () => {
  assert.equal(toRow({ kind: 'chase', text: 'x' }, now).at, now);
  assert.equal(toRow({ kind: 'chase', text: 'x', at: 'yesterday-ish' }, now).at, now);
});

test('text is kept as a string and source can be named by the caller', () => {
  const row = toRow({ kind: 'alert', text: 42, source: 'bank-change-hold' }, now);
  assert.deepEqual([row.text, row.source], ['', 'bank-change-hold']);
});
