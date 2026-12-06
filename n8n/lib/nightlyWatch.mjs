// Nightly watch (#215): reviewer messages listing the engine's new catches (new_catches.json).
// Figures are printed exactly as the engine wrote them (`gbp`); nothing is recomputed here.

export const LIMIT = 4000; // Telegram rejects text over 4,096 characters

/** The catches in one HTTP item: n8n splits a JSON array into one item per catch; a whole array also works. */
export const newCatches = (body) => (Array.isArray(body) ? body : [body]).filter((c) => c && c.id);

/** Only the batch the engine wrote today: a stale file that was not republished is never sent twice. */
export const firstSeenOn = (catches, todayISO) => catches.filter((c) => c.firstSeen === todayISO);

const entry = (c, i) => {
  const tail = [`   ${[c.gbp, c.deadline ? `deadline ${c.deadline}` : "no deadline"].filter(Boolean).join(" · ")}`,
    ...(c.url ? [`   ${c.url}`] : [])].join("\n");
  const head = `${i + 1}. ${c.clientName ?? c.client}: ${c.title}`;
  const room = LIMIT - 200 - tail.length; // a long title is cut; the figure, deadline and link always stay
  return `${head.length > room ? `${head.slice(0, room - 1)}…` : head}\n${tail}`;
};

/** firm: { name, reviewerFirst }. One message per Telegram-sized batch, split between catches; [] when nothing is new. */
export function nightlyMessages(catches, firm) {
  if (!catches.length) return [];
  const n = catches.length, out = [];
  let text = `${firm.name} nightly watch: ${n} new catch${n === 1 ? "" : "es"} for ${firm.reviewerFirst} to review before any client hears.`;
  catches.forEach((c, i) => {
    const e = entry(c, i);
    if (text.length + 1 + e.length > LIMIT) { out.push(text); text = `${firm.name} nightly watch (continued):`; }
    text += `\n${e}`;
  });
  return [...out, text];
}
