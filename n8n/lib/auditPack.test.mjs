import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, summarise, isFridayFivePm, inWeek, auditRows } from './auditPack.mjs';

test('toCsv escapes commas, quotes and newlines', () => {
  const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'one\ntwo' }, { a: 'plain', b: null, c: 3 }], ['a', 'b', 'c']);
  assert.equal(csv, 'a,b,c\r\n"x,y","say ""hi""","one\ntwo"\r\nplain,,3\r\n');
});

test('toCsv neutralises formula-like cells', () => {
  assert.equal(toCsv([{ a: '=SUM(A1)' }, { a: '@x,y' }, { a: ' -1' }], ['a']), "a\r\n'=SUM(A1)\r\n\"'@x,y\"\r\n' -1\r\n");
  assert.equal(toCsv([{ a: '\n=1' }], ['a']), 'a\r\n"\'\n=1"\r\n');
});

test('summarise counts approved, edited, held and delivered', () => {
  const decisions = [{ action: 'approve' }, { action: 'approve' }, { action: 'edit' }, { action: 'hold' }];
  const chases = [{ outcome: 'sent' }, { outcome: 'held' }, { outcome: 'delivered' }];
  const s = summarise(decisions, chases);
  assert.deepEqual({ ...s, text: undefined }, { decisions: 4, approved: 2, edited: 1, held: 1, chases: 3, delivered: 2, text: undefined });
  assert.equal(s.text, '4 decisions: 2 approved, 1 edited, 1 held. 2 of 3 chases delivered.');
});

test('empty week says 0 decisions honestly', () => {
  const s = summarise([], []);
  assert.equal(s.decisions, 0);
  assert.equal(s.text, '0 decisions this week: nothing approved, edited or held. 0 of 0 chases delivered.');
  assert.equal(toCsv(auditRows([], [])), 'type,at,item,action,by,note\r\n');
});

test('isFridayFivePm uses London time across BST and GMT', () => {
  assert.equal(isFridayFivePm(new Date('2026-12-04T17:00:00Z')), true);
  assert.equal(isFridayFivePm(new Date('2026-07-03T16:30:00Z')), true);
  assert.equal(isFridayFivePm(new Date('2026-07-03T17:00:00Z')), false);
  assert.equal(isFridayFivePm(new Date('2026-12-03T17:00:00Z')), false);
});

test('inWeek keeps the 7 days up to now; auditRows merges in time order', () => {
  const now = new Date('2026-12-04T17:00:00Z');
  const rows = [{ at: '2026-11-27T16:59:00Z' }, { at: '2026-11-28T09:00:00Z' }, { at: '2026-12-04T18:00:00Z' }, { at: 'bad' }];
  assert.deepEqual(inWeek(rows, now, 'at'), [{ at: '2026-11-28T09:00:00Z' }]);
  const autumn = [{ at: '2026-10-23T15:59:00Z' }, { at: '2026-10-23T16:30:00Z' }];
  assert.deepEqual(inWeek(autumn, new Date('2026-10-30T17:00:00Z'), 'at'), [{ at: '2026-10-23T16:30:00Z' }]);
  const spring = [{ at: '2026-03-27T17:30:00Z' }, { at: '2026-03-27T16:30:00Z' }];
  assert.deepEqual(inWeek(spring, new Date('2026-04-03T16:00:00Z'), 'at'), [{ at: '2026-03-27T17:30:00Z' }]);
  const merged = auditRows([{ at: '2026-12-02T10:00:00Z', item: 'deal', action: 'approve', by: 'Fiona' }],
    [{ sent_at: '2026-12-01T09:00:00Z', to: 'Maya', outcome: 'sent', approved_by: 'Fiona', count: 4, total: '£403.20' }]);
  assert.deepEqual(merged.map((r) => r.item), ['chase:Maya', 'deal']);
  assert.equal(merged[0].note, '4 missing, £403.20');
});
