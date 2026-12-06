// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Build reply": {
    module: "lib/agentReply.mjs",
    adapter: `
const m = $('Deal question?').first().json, d = $input.first().json, r = FIRM.reviewerFirst;
const msg = (m.heard ? 'Heard: ' + m.heard + '. ' : '') +
  (!m.ok ? notSetUp(r, FIRM.name) : m.asksDeal ? dealReply(d, r, ' ') : answerReply(d, r, ' '));
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
return [{ json: { twiml: '<?xml version="1.0" encoding="UTF-8"?><Response><Message>' + esc(msg) + '</Message></Response>' } }];
`,
  },
  "Compose intake": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const m = $('Read message').first().json;
const read = $('Read receipt').first().json;
const raw = read && read.content && read.content[0] ? read.content[0].text : read;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'application/pdf': 'pdf' };
const ext = EXT[String(m.mediaType)] || 'jpg';
const b = ($('Download media').first().binary || {}).data || {};
const out = { json: {
  readJson: intakeReadJson(raw, m.text),
  sender: String(m.from || 'whatsapp'),
  receivedAt: new Date().toISOString(),
} };
out.binary = { data: { data: b.data, mimeType: b.mimeType || String(m.mediaType), fileName: 'receipt.' + ext } };
return [out];
`,
  },
  "Build intake reply": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const res = $input.first().json;
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fionaText = reviewerNote(res, 'WhatsApp');
return [{ json: {
  twiml: '<?xml version="1.0" encoding="UTF-8"?><Response><Message>' + esc(intakeReply(res)) + '</Message></Response>',
  stored: fionaText !== '',
  fionaText,
} }];
`,
  },
};
