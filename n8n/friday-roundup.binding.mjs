// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Signed items this week": {
    module: "lib/roundup.mjs",
    adapter: `
const firedAt = $('Every Friday 16:00').first().json.timestamp ?? new Date().toISOString();
const rows = $input.all().map((i) => i.json).filter((r) => Object.keys(r).length);
return weekSignedItems(rows, firedAt).map((json) => ({ json }));
`,
  },
  "Build client summaries": {
    module: "lib/roundup.mjs",
    adapter: `
const signed = $input.all().map((i) => i.json);
return groupByClient(signed)
  .map((g) => buildSummary(g.client, g.items, FIRM.signOff))
  .filter(Boolean)
  .map((json) => ({ json }));
`,
  },
};
