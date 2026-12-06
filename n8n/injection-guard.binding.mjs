// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Check message": {
    module: "lib/injectionGuard.mjs",
    adapter: `
return $input.all().map((item) => {
  const m = item.json;
  const text = String(m.text ?? '');
  const { flagged, reasons } = checkMessage(text);
  return { json: { channel: String(m.channel || 'telegram').toLowerCase(), from: m.from || '', text, flagged, reasons, reply: flagged ? holdReply(FIRM.reviewerFirst) : '' } };
});
`,
  },
  "Return held": {
    module: "lib/injectionGuard.mjs",
    adapter: `
const m = $('Check message').item.json;
return { json: { pass: false, ...m } };
`,
  },
  "Return clean (pass through)": {
    module: "lib/injectionGuard.mjs",
    adapter: `
return { json: { pass: true, ...$json } };
`,
  },
};
