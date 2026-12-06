export default {
  "Build reviewer message": {
    module: "lib/nightlyWatch.mjs",
    adapter: `
const catches = $input.all().flatMap((i) => newCatches(i.json));
return [{ json: { count: catches.length, message: nightlyMessage(catches, FIRM) } }];
`,
  },
};
