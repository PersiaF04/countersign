// Desk digest: one weekday-morning Telegram summary of the open queue from /api/cases rows.
// Money is integer pence; formatting to GBP happens here, never in the model.

export function gbp(pence) {
  const n = Math.round(Number(pence) || 0);
  const abs = Math.abs(n);
  const pounds = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}£${pounds}.${String(abs % 100).padStart(2, "0")}`;
}

const CLOSED = new Set(["decided", "resolved"]);
export const isOpen = (r) => !!r && !CLOSED.has(r.status);
const pence = (r) => (Number.isFinite(r?.atRisk_pence) ? r.atRisk_pence : 0);

/** Due label: "due YYYY-MM-DD", "(overdue)" once past todayISO, nothing when unknown. */
export function dueLabel(due, todayISO) {
  if (!due) return "";
  return String(due).slice(0, 10) < String(todayISO).slice(0, 10) ? `due ${due} (overdue)` : `due ${due}`;
}

/** One line per case: client — headline · £x · due · waiting on client. */
export function caseLine(r, todayISO) {
  const meta = [
    ...(pence(r) ? [gbp(pence(r))] : []),
    ...(r.due ? [dueLabel(r.due, todayISO)] : []),
    ...(r.question ? ["waiting on client"] : []),
  ];
  const head = `${r.client?.name ?? "Client"} — ${r.headline ?? r.title ?? "needs review"}`;
  return meta.length ? `${head} · ${meta.join(" · ")}` : head;
}

/** rows: /api/cases array. Returns { text, open, atRisk_pence }. An empty queue still yields text.
 *  Each top-3 line links its case page, where every figure shows its source. */
export function buildDigest(rows, todayISO) {
  const open = (Array.isArray(rows) ? rows : []).filter(isOpen);
  const atRisk_pence = open.reduce((s, r) => s + pence(r), 0);
  const day = String(todayISO ?? "").slice(0, 10);
  if (!open.length) return { text: `Desk digest ${day}: all clear — no open cases.`, open: 0, atRisk_pence: 0 };
  const top = [...open].sort((a, b) => pence(b) - pence(a)).slice(0, 3);
  const waiting = open.filter((r) => r.question).length;
  const text = [
    `Desk digest ${day}: ${open.length} open case${open.length === 1 ? "" : "s"}, ${gbp(atRisk_pence)} at risk${waiting ? `, ${waiting} waiting on client` : ""}.`,
    "",
    "Top by money at risk:",
    ...top.map((r, i) => `${i + 1}. ${caseLine(r, todayISO)}${r.url ? `\n   ${r.url}` : ""}`),
  ].join("\n");
  return { text, open: open.length, atRisk_pence };
}
