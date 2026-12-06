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
};
