// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Signed items this week (MOCK)": {
    module: "lib/roundupFixture.mjs",
    adapter: `
return SIGNED_ITEMS.map((json) => ({ json }));
`,
  },
  "Build client summaries": {
    module: "lib/roundup.mjs",
    adapter: `
const signed = $input.all().map((i) => i.json);
return groupByClient(signed)
  .map((g) => buildSummary(g.client, g.items))
  .filter(Boolean)
  .map((json) => ({ json }));
`,
  },
};
