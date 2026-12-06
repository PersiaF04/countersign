// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Read message": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const item = $input.first();
const b = item.binary || {};
const key = Object.keys(b).find((k) => k.startsWith("attachment"));
const att = key ? b[key] : null;
const allowed = (() => { try { return $env.EMAIL_RECEIPTS_ALLOWED || ""; } catch (e) { return ""; } })();
const g = emailReceiptGate(item.json, allowed, att ? att.mimeType : null);
const out = { json: g };
if (att) out.binary = { data: { data: att.data, mimeType: att.mimeType, fileName: att.fileName || "receipt" } };
return [out];
`,
  },
  "Compose intake": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const m = $('Read message').first().json;
const read = $('Read receipt').first().json;
const raw = read && read.content && read.content[0] ? read.content[0].text : read;
const b = ($('Read message').first().binary || {}).data || {};
return [{ json: {
  readJson: intakeReadJson(raw, m.subject),
  sender: m.sender,
  receivedAt: m.receivedAt,
}, binary: { data: { data: b.data, mimeType: b.mimeType || 'application/octet-stream', fileName: b.fileName || 'receipt' } } }];
`,
  },
  "Build intake reply": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const res = $input.first().json;
const fionaText = reviewerNote(res, 'Email');
return [{ json: { stored: fionaText !== '', fionaText } }];
`,
  },
};
