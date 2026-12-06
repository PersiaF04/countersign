// Deadline watch: open questions to clients whose reply-by date has passed (or was never set).

const CLOSED = new Set(["decided", "resolved"]);

/** True when `due` is missing/unparseable or strictly before nowISO. A date-only due counts as end of that UTC day. */
export function isPastDue(due, nowISO) {
  if (!due) return true;
  const s = String(due);
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T23:59:59.999Z` : s);
  if (Number.isNaN(t)) return true;
  return t < Date.parse(nowISO);
}

/** rows: /api/cases array → [{ client, question, caseUrl, due }] for open rows with a question that is overdue. */
export function overdueQuestions(rows, nowISO) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && !CLOSED.has(r.status))
    .filter((r) => typeof r.question === "string" && r.question.trim() !== "")
    .filter((r) => isPastDue(r.due, nowISO))
    .map((r) => ({ client: r.client?.name ?? r.client?.id ?? "Client", question: r.question.trim(), caseUrl: r.url ?? null, due: r.due ?? null }));
}

/** One Telegram message for the whole list; null when there is nothing to send. */
export function watchMessage(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const n = list.length;
  return [
    `${n} client question${n === 1 ? " is" : "s are"} past due:`,
    ...list.map((q) => [
      `• ${q.client}${q.due ? ` (due ${q.due})` : " (no due date)"}: ${q.question}`,
      ...(q.caseUrl ? [`  ${q.caseUrl}`] : []),
    ].join("\n")),
  ].join("\n");
}
