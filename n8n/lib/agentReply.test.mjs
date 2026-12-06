// #266: every Code node must compile the way n8n runs it, and the agent replies keep the sample firm's text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const N8N = fileURLToPath(new URL('..', import.meta.url));
// n8n's Code node runs jsCode as an async function body, so top-level return and await are legal.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const exports = readdirSync(N8N).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(readFileSync(join(N8N, f), 'utf8'))]);

test('every Code node in every export parses as an async function body', () => {
  let count = 0;
  for (const [file, wf] of exports) for (const node of wf.nodes ?? []) {
    if (typeof node.parameters?.jsCode !== 'string') continue;
    count++;
    assert.doesNotThrow(() => new AsyncFunction(node.parameters.jsCode), `${file}:${node.name}`);
  }
  assert.ok(count > 20, `only ${count} Code nodes found`);
});

// A `={{ ... }}` parameter is a JS expression; #160 lost `$json` from several, so `.hasDoc` broke routing.
test('every {{ }} expression in every export parses as JavaScript', () => {
  let count = 0;
  const walk = (v, at) => {
    if (typeof v === 'string' && v.startsWith('=')) for (const [, expr] of v.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
      count++;
      assert.doesNotThrow(() => new Function(`return (${expr})`), `${at}: ${expr}`);
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  };
  for (const [file, wf] of exports) walk(wf.nodes, file);
  assert.ok(count > 50, `only ${count} expressions found`);
});

const code = (wf, name) => exports.find(([f]) => f === `${wf}.json`)[1].nodes.find((n) => n.name === name).parameters.jsCode;
const run = (wf, name, input, refs = {}) =>
  new AsyncFunction('$input', '$', code(wf, name))({ first: () => ({ json: input }) }, (n) => ({ first: () => ({ json: refs[n] }) }));
const json = async (...a) => (await run(...a))[0].json;

test('Telegram Read message reads commands, deal questions and attachments', async () => {
  const read = (message) => json('telegram-agent', 'Read message', { message });
  assert.deepEqual(await read({ text: ' /queue ', chat: { id: 7 } }), {
    chatId: 7, text: '/queue', voiceId: '', fileId: '', isVoice: false, hasDoc: false, isCommand: true, asksDeal: false,
    message: { text: ' /queue ', chat: { id: 7 } },
  });
  assert.equal((await read({ text: '/start' })).asksDeal, true);
  assert.equal((await read({ text: '/queued' })).isCommand, false);
  assert.equal((await read({ text: 'Can I take it on 60 days?' })).asksDeal, false);
  const doc = await read({ photo: [{ file_id: 'a' }, { file_id: 'b' }], voice: { file_id: 'v' } });
  assert.deepEqual([doc.fileId, doc.hasDoc, doc.voiceId, doc.isVoice], ['b', true, 'v', true]);
});

const deal = { verdict: { headline: 'Take it' }, alerts: [{ title: 'Bank change', amount: { display: '£1.00' }, action: 'Call.' }], question_for_maya: { text: 'When?' } };
const TG_DEAL = 'Fiona agent (draft, Fiona reviews before anything is final):\n\nTake it.\n\nAlso: Bank change £1.00 is on hold. Call.\n\nOne question: When?';

test('Telegram replies keep the sample firm text', async () => {
  const reply = (m, d) => json('telegram-agent', 'Build reply', d, { 'Read message': m });
  assert.equal((await reply({ asksDeal: true }, deal)).text, TG_DEAL);
  assert.equal((await reply({ asksDeal: true }, { verdict: { headline: 'No' } })).text,
    'Fiona agent (draft, Fiona reviews before anything is final):\n\nNo.');
  assert.equal((await reply({}, { answer: 'Yes' })).text, 'Yes\n\n(Fiona will confirm before you reply to Steamline.)');
  assert.equal((await reply({}, {})).text, 'I will check with Fiona and come back to you.');
  const [voice] = await run('telegram-agent', 'Voice reply', { transcript: 'hi', answer: 'A', audio: 'b64' });
  assert.deepEqual(voice, {
    json: { text: 'Heard: "hi"\n\nA\n\n(Draft: Fiona confirms before you reply to Steamline.)' },
    binary: { data: { data: 'b64', mimeType: 'audio/mpeg', fileName: 'fiona-agent.mp3' } },
  });
  assert.equal((await json('telegram-agent', 'Voice reply', {})).text,
    'I could not hear that. Try typing it.\n\n(Draft: Fiona confirms before you reply to Steamline.)');
});

test('WhatsApp replies keep the sample firm text', async () => {
  const twiml = async (m, d) => (await json('whatsapp-agent', 'Build reply', d, { 'Deal question?': m })).twiml
    .replace('<?xml version="1.0" encoding="UTF-8"?><Response><Message>', '').replace('</Message></Response>', '');
  assert.equal(await twiml({ heard: 'x', ok: false }, {}), 'Heard: x. This number is not set up for Larkhall. Ask Fiona at Keane &amp; Keith.');
  assert.equal(await twiml({ ok: true, asksDeal: true }, deal), TG_DEAL.replace(/\n\n/g, ' '));
  assert.equal(await twiml({ ok: true }, { answer: 'Yes' }), 'Yes (Fiona will confirm before you reply to Steamline.)');
  assert.equal(await twiml({ ok: true }, {}), 'I will check with Fiona and come back to you.');
});
