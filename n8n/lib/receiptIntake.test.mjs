import { test } from 'node:test';
import assert from 'node:assert/strict';
import { intakeReadJson, intakeSender, intakeReceivedAt, decisionItem, intakeSummary, intakeReply, reviewerNote, emailReceiptGate } from './receiptIntake.mjs';

test('intakeReadJson needs a checked amount, a usable date and a named supplier', () => {
  assert.equal(intakeReadJson({ amount_pence: 8400, date: '2026-10-03' }, 'Brewline'),
    '{"amount_pence":8400,"date":"2026-10-03","supplier":"Brewline","replayed":false}');
  assert.equal(intakeReadJson({ amount_pence: 8400, date: '2026-10-03' }, ''), '');
  assert.equal(intakeReadJson({ amount_pence: '8400', date: '2026-10-03' }, 'Brewline'), '');
  assert.equal(intakeReadJson({ amount_pence: 8400, date: 'not a date' }, 'Brewline'), '');
  assert.equal(intakeReadJson('not json', 'Brewline'), '');
});

test('intakeReadJson accepts an undated read (medium-confidence matches exist)', () => {
  assert.equal(intakeReadJson({ amount_pence: 8400, date: null }, 'Brewline'),
    '{"amount_pence":8400,"date":null,"supplier":"Brewline","replayed":false}');
});

test('intakeSender names the sender, then the chat, never the request', () => {
  assert.equal(intakeSender({ from: { username: 'fiona' }, chat: { id: 1 } }), 'fiona');
  assert.equal(intakeSender({ from: { first_name: 'Fiona', last_name: 'Keane' } }), 'Fiona Keane');
  assert.equal(intakeSender({ chat: { id: 42 } }), '42');
  assert.equal(intakeSender({}), 'telegram');
});

test('intakeReceivedAt reads the unix message date, else now', () => {
  assert.equal(intakeReceivedAt({ date: 1765123200 }), '2025-12-07T16:00:00.000Z');
  const now = new Date('2026-12-06T12:00:00Z');
  assert.equal(intakeReceivedAt({}, now), now.toISOString());
});

const matched = {
  id: 'f-abc', duplicate: false,
  proposal: { client: 'larkhall', kind: 'document', match: {
    bank_line: { date: '2026-10-03', pence: 8400, payee: 'BREWLINE LTD' },
    confidence: 'high', reason: 'Same amount to the penny within 3 days.' } },
};

test('a proposed match names the line and builds the decision item the web consumer writes', () => {
  const s = intakeSummary(matched);
  assert.equal(s.hasMatch, true);
  assert.equal(s.decisionItem, 'receipt:f-abc.2026-10-03.8400.brewline-ltd');
  assert.match(s.approveText, /84\.00/);
  assert.match(s.approveText, /BREWLINE LTD/);
});

test('stored, duplicate and error each get an honest line', () => {
  assert.equal(intakeSummary({ id: 'f-1', proposal: { client: '_inbox', kind: 'file' } }).storedText.includes('_inbox'), true);
  assert.match(intakeSummary({ id: 'f-1', duplicate: true, stored: { path: 'x' } }).storedText, /already on file/);
  assert.match(intakeSummary({ error: 'the intake engine could not run on this deploy' }).storedText, /could not be stored/);
  assert.match(intakeSummary(null).storedText, /Nothing was filed/);
});

test('intakeReply tells the sender the outcome without reviewer internals', () => {
  assert.match(intakeReply(matched), /BREWLINE LTD £84\.00/);
  assert.match(intakeReply(matched), /reviewer confirms/);
  assert.match(intakeReply({ id: 'f-1', duplicate: true }), /already on file/i);
  assert.match(intakeReply({ error: 'engine down' }), /nothing was filed/i);
  assert.match(intakeReply({ id: 'f-1', proposal: { client: '_inbox', kind: 'file' } }), /filed for the firm/);
});

test('reviewerNote pings the reviewer only when something new was stored', () => {
  assert.match(reviewerNote(matched, 'WhatsApp'), /BREWLINE LTD £84\.00/);
  assert.match(reviewerNote(matched, 'WhatsApp'), /Receipts tab/);
  assert.match(reviewerNote({ id: 'f-1', proposal: { client: '_inbox', kind: 'file' } }, 'WhatsApp'), /inbox for routing/);
  assert.equal(reviewerNote({ id: 'f-1', duplicate: true }, 'WhatsApp'), '');
  assert.equal(reviewerNote({ error: 'engine down' }, 'WhatsApp'), '');
  assert.equal(reviewerNote(null, 'WhatsApp'), '');
});

test("emailReceiptGate normalises the IMAP item and gates on the allow-list", () => {
  const email = { from: { text: "Maya <maya@jordan-lee.example>", value: [{ address: "maya@jordan-lee.example" }] }, subject: "bluebell invoice", date: "2026-12-01T09:00:00Z" };
  assert.deepEqual(emailReceiptGate(email, "jordan-lee.example", "image/jpeg"), {
    sender: "Maya <maya@jordan-lee.example>", ok: true, hasReceipt: true, mimeType: "image/jpeg",
    subject: "bluebell invoice", receivedAt: "2026-12-01T09:00:00.000Z" });
});

test("emailReceiptGate refuses unlisted senders and non-receipt attachments", () => {
  const email = { from: "stranger@example.com", subject: "hi", date: "bad" };
  const g = emailReceiptGate(email, "larkhall.example", "application/pdf");
  assert.equal(g.ok, false);
  assert.equal(g.hasReceipt, false);
  assert.equal(emailReceiptGate(email, "stranger@", "text/plain").hasReceipt, false);
  assert.equal(emailReceiptGate(email, "stranger@", null).hasReceipt, false);
});
