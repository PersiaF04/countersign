// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Compose intake": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const msg = ($('Receipt in (from router)').first().json.message) || {};
const read = $('Model read (narrow, checked)').first().json;
const raw = read && read.content && read.content[0] ? read.content[0].text : read;
return [{ json: {
  readJson: intakeReadJson(raw, msg.caption),
  sender: intakeSender(msg),
  receivedAt: intakeReceivedAt(msg),
} }];
`,
  },
  "Summarise intake": {
    module: "lib/receiptIntake.mjs",
    adapter: `
const s = intakeSummary($input.first().json);
return [{ json: s }];
`,
  },
};
