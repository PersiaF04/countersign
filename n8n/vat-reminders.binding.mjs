// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Check VAT deadline": {
    module: "lib/vatDeadline.mjs",
    adapter: `
// MOCKED: the case API has no VAT period end yet, so the quarter end is a synthetic constant.
const VAT_PERIOD_END = '2026-11-30';
const BASE = 'https://COUNTERSIGN_BASE_URL';
const today = $now.setZone('Europe/London').toISODate();
const due = vatDue(VAT_PERIOD_END);
const { daysLeft, nudge } = nudgeFor(today, due);
if (!nudge) return []; // not 14, 7 or 2 days out: nothing to send today
const cases = $input.all().flatMap((i) => (Array.isArray(i.json) ? i.json : [i.json]));
return cases
  .filter((c) => c.kind === 'vat-check')
  .map((c) => {
    const url = /^https?:/.test(c.url ?? '') ? c.url : BASE + (c.url ?? \`/cases/\${c.id}\`);
    const message = \`VAT return for \${c.client?.name ?? 'client'} is due \${due} (\${daysLeft} days left; period end \${VAT_PERIOD_END}).\n\${c.title ?? ''}\nReview the case: \${url}\`;
    return { json: { caseId: c.id, due, daysLeft, url, message } };
  });
`,
  },
};
