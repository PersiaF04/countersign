// Weekly receipt chase: one plain, polite message listing each missing receipt. No model.
// `missing` items: { date: "YYYY-MM-DD", pence: integer, supplier?: string }.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const gbp = (pence) => `£${Math.floor(pence / 100)}.${String(pence % 100).padStart(2, "0")}`;
const day = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

// receipts.json body -> missing items; null when the body is not receipts.json.
export function missingFrom(body) {
  if (!Array.isArray(body?.items)) return null;
  return body.items
    .filter((i) => i.status === "missing")
    .map((i) => ({ date: i.date, pence: i.amount?.pence ?? 0, supplier: i.supplier }));
}

export function buildChase(missing, { to = "Maya", from = "the team" } = {}) {
  const items = missing ?? [];
  const total_pence = items.reduce((s, m) => s + m.pence, 0);
  if (!items.length) return { text: "", count: 0, total_pence: 0 };
  const noun = items.length === 1 ? "receipt" : "receipts";
  const lines = items.map((m) => `- ${gbp(m.pence)} on ${day(m.date)}${m.supplier ? ` (${m.supplier})` : ""}`);
  const text = [
    `Hi ${to},`, "",
    `We still need ${items.length} ${noun} for these payments (${gbp(total_pence)} in total):`,
    ...lines, "",
    `Could you send a photo or PDF of each one this week? Thank you, ${from}`,
  ].join("\n");
  return { text, count: items.length, total_pence };
}
