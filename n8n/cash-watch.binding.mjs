// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Check next 30 days": {
    module: "lib/cashWatch.mjs",
    adapter: `
// Synthetic Larkhall forecast served by the app (deal.json); balances are pence.
const s = $input.first().json.series;
const key = seriesKey(s);
const today = $now.setZone('Europe/London').toISODate();
const low = lowPoint(s, 30, today, key);
const dip = usualDip(s, key);
const label = key === 'with_deal' ? 'cash forecast with the deal' : 'cash forecast';
const text = breachMessage(low, { dip, label, link: 'https://larkhall-deal-check.vercel.app' });
return [{ json: { breach: text !== null, text: text ?? '', series: key, low, usual_dip_pence: dip } }];
`,
  },
};
