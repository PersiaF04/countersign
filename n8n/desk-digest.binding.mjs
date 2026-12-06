// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Build digest": {
    module: "lib/digest.mjs",
    adapter: `
const today = $now.setZone('Europe/London').toISODate();
const rows = $input.all()
  .flatMap((i) => (Array.isArray(i.json) ? i.json : [i.json]))
  .filter((r) => r && Object.keys(r).length);
return [{ json: buildDigest(rows, today) }];
`,
  },
};
