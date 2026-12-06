export default {
  "Build reviewer message": {
    module: "lib/nightlyWatch.mjs",
    adapter: `
const today = $now.setZone('Europe/London').toISODate();
const catches = raisedOn($input.all().flatMap((i) => newCatches(i.json)), today);
const messages = nightlyMessages(catches, FIRM);
if (!messages.length) return [{ json: { count: 0, message: null } }];
return messages.map((m) => ({ json: { count: catches.length, batch: catches[0].batch, ...m } }));
`,
  },
  "Build delivery ack": {
    module: "lib/nightlyWatch.mjs",
    adapter: `
// Runs only after every Telegram send succeeded (a failed send stops the workflow), so nothing unsent is acked.
const body = ackBody($('Build reviewer message').all().map((i) => i.json), $input.all().length);
return body ? [{ json: body }] : [];
`,
  },
};
