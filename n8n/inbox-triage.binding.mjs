// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Classify (rules)": {
    module: "lib/triage.mjs",
    adapter: `
return $input.all().map(({ json }) => {
  const b = json.body ?? json;
  const msg = { from: String(b.from ?? ''), subject: String(b.subject ?? ''), body: String(b.body ?? ''), attachments: Array.isArray(b.attachments) ? b.attachments : [] };
  const pay = { invoice_id: String(b.invoice_id ?? ''), amount: Number(b.amount ?? 0) }; // passed on to the hold (#404)
  return { json: { ...msg, ...pay, ...classifyInbound(msg) } };
});
`,
  },
  "Clamp model label": {
    module: "lib/triage.mjs",
    adapter: `
const msg = $('Classify (rules)').item.json;
return [{ json: { ...msg, ...classifyOther($input.item.json) } }];
`,
  },
};
