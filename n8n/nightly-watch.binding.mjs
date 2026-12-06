export default {
  "Build reviewer message": {
    module: "lib/nightlyWatch.mjs",
    adapter: `
const today = $now.setZone('Europe/London').toISODate();
const catches = firstSeenOn($input.all().flatMap((i) => newCatches(i.json)), today);
const messages = nightlyMessages(catches, FIRM);
if (!messages.length) return [{ json: { count: 0, message: null } }];
return messages.map((message) => ({ json: { count: catches.length, message } }));
`,
  },
};
