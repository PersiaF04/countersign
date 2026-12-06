// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Check sender domain": {
    module: "lib/triage.mjs",
    adapter: `
// Known suppliers from the Larkhall pack. Anything else is unknown.
const KNOWN = ['bluebellcoffee.test', 'meridiangreencoffee.test', 'altiplanocoffee.test', 'pressmarkpackaging.test'];
return $input.all().map(({ json }) => {
  const b = json.body ?? json;
  const msg = { from: String(b.from ?? ''), subject: String(b.subject ?? ''), body: String(b.body ?? '') };
  const hold = bankChangeHold(msg, KNOWN);
  return { json: { ...hold, subject: msg.subject, invoice_id: String(b.invoice_id ?? ''), amount: Number(b.amount ?? 0) } };
});
`,
  },
};
