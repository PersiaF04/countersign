// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Build audit pack": {
    module: "lib/auditPack.mjs",
    adapter: `
const firedAt = new Date($('Fridays 17:00').first().json.timestamp ?? Date.now());
const rowsOf = (node) => $(node).all().map((i) => i.json).filter((r) => Object.keys(r).length);
const decisions = inWeek(rowsOf('Read Decisions log'), firedAt, 'at');
const chases = inWeek(rowsOf('Read Chases'), firedAt, 'sent_at');
const s = summarise(decisions, chases);
const day = firedAt.toISOString().slice(0, 10);
const offSchedule = isFridayFivePm(firedAt) ? '' : 'Off-schedule run (manual test). ';
return [{ json: { ...s, csv: toCsv(auditRows(decisions, chases)), fileName: \`larkhall-audit-week-to-\${day}.csv\`, caption: \`\${offSchedule}Larkhall audit pack, week to \${day}. \${s.text}\` } }];
`,
  },
};
