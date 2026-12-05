// Weekly audit pack: pure helpers. weekly-audit-pack.json's Code node inlines this file (keep in sync).
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const COLUMNS = ['type', 'at', 'item', 'action', 'by', 'note'];

export function isFridayFivePm(now) {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return p.weekday === 'Fri' && p.hour === '17';
}

// RFC 4180 quoting, plus a leading ' on formula-like cells so a spreadsheet never evaluates them.
function cell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(rows, columns = COLUMNS) {
  return [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function inWeek(rows, now, key) {
  const end = now.getTime();
  return rows.filter((r) => {
    const t = Date.parse(r[key]);
    return t > end - WEEK_MS && t <= end;
  });
}

export function auditRows(decisions, chases) {
  const d = decisions.map((r) => ({ type: 'decision', at: r.at, item: r.item, action: r.action, by: r.by, note: r.note }));
  const c = chases.map((r) => ({ type: 'chase', at: r.sent_at, item: `chase:${r.to}`, action: r.outcome, by: r.approved_by, note: `${r.count} missing, ${r.total}` }));
  return [...d, ...c].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function summarise(decisions, chases) {
  const count = (action) => decisions.filter((r) => r.action === action).length;
  const s = { decisions: decisions.length, approved: count('approve'), edited: count('edit'), held: count('hold') };
  s.chases = chases.length;
  s.delivered = chases.filter((r) => r.outcome === 'sent' || r.outcome === 'delivered').length;
  const head = s.decisions
    ? `${plural(s.decisions, 'decision')}: ${s.approved} approved, ${s.edited} edited, ${s.held} held.`
    : '0 decisions this week: nothing approved, edited or held.';
  s.text = `${head} ${s.delivered} of ${plural(s.chases, 'chase')} delivered.`;
  return s;
}
