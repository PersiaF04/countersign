// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Gate": {
    module: "lib/deliver.mjs",
    adapter: `
return $input.all().map(({ json }) => ({ json: gateDecision(json.body ?? json) }));
`,
  },
};
