// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Format error": {
    module: "lib/errorAlert.mjs",
    adapter: `
return [{ json: { text: formatError($input.first()?.json) } }];
`,
  },
};
