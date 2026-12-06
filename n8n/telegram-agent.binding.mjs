// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Read message": {
    module: "lib/agentReply.mjs",
    adapter: `
return [{ json: readTelegram($input.first().json.message || {}) }];
`,
  },
  "Voice reply": {
    module: "lib/agentReply.mjs",
    adapter: `
const v = $input.first().json;
const out = { json: { text: voiceReply(v, FIRM.reviewerFirst) } };
if (v.audio) out.binary = { data: { data: v.audio, mimeType: 'audio/mpeg', fileName: voiceFile(FIRM.reviewerFirst) } };
return [out];
`,
  },
  "Build reply": {
    module: "lib/agentReply.mjs",
    adapter: `
const m = $('Read message').first().json, d = $input.first().json;
return [{ json: { text: m.asksDeal ? dealReply(d, FIRM.reviewerFirst) : answerReply(d, FIRM.reviewerFirst) } }];
`,
  },
};
