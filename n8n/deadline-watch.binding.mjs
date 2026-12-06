// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
export default {
  "Find overdue questions": {
    module: "lib/deadlines.mjs",
    adapter: `
const rows = $input.all()
  .flatMap((i) => (Array.isArray(i.json) ? i.json : [i.json]))
  .filter((r) => r && Object.keys(r).length);
const questions = overdueQuestions(rows, $now.toUTC().toISO());
return [{ json: { count: questions.length, questions, message: watchMessage(questions) } }];
`,
  },
};
