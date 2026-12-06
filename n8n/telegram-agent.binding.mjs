// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
import { READ_ALLOW_LIST } from "./fiona-commands.binding.mjs";

// Execute Workflow nodes and the workflow each runs; the id comes from n8n/ids.json (#280).
export const calls = { "Run receipt drop-off": "receipt-dropoff", "Run bot command": "fiona-commands" };

export default {
  "Check allow-list": {
    module: "lib/commands.mjs",
    adapter: READ_ALLOW_LIST + `
return [{ json: gateChat($input.first().json, chatAllowList) }];
`,
  },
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
