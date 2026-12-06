// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Build chase message": {
    module: "lib/receiptChase.mjs",
    adapter: `
// MOCKED fallback: the preparer's known missing items (synthetic, = receipts.json) if the app does not serve the file.
const FALLBACK = [
  { date: '2026-10-03', pence: 8400 }, { date: '2026-10-16', pence: 8280 },
  { date: '2026-11-11', pence: 14400 }, { date: '2026-11-18', pence: 9240 },
];
const fromApp = missingFrom($input.first().json);
const { text, count, total_pence } = buildChase(fromApp ?? FALLBACK, { from: FIRM.reviewerFirst });
if (!count) return []; // nothing missing: nothing to approve or send
return [{ json: { to: 'Maya', text, count, total_pence, total: gbp(total_pence), source: fromApp ? 'receipts.json' : 'fallback list' } }];
`,
  },
};
