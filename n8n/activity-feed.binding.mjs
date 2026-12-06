// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "toRow": {
    module: "lib/activity.mjs",
    adapter: `
const now = $now.toUTC().toISO();
return $input.all().map(({ json }) => ({ json: toRow(json.body ?? json, now) }));
`,
  },
};
