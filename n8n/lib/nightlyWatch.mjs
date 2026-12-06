// Nightly watch (#215, #312): reviewer messages listing the engine's new catches (new_catches.json), and the
// delivery ack posted back once every message is sent, so an unsent catch is raised again the next night.
// Figures are printed exactly as the engine wrote them (`gbp`); nothing is recomputed here.

export const LIMIT = 4000; // Telegram rejects text over 4,096 characters

/** The catches in one HTTP item: n8n splits a JSON array into one item per catch; a whole array also works. */
export const newCatches = (body) => (Array.isArray(body) ? body : [body]).filter((c) => c && c.id);

/** Only the batch the engine wrote today: a stale file that was not republished is never sent twice. */
export const raisedOn = (catches, todayISO) => catches.filter((c) => c.raised === todayISO);

const entry = (c, i) => {
  const tail = [`   ${[c.gbp, c.deadline ? `deadline ${c.deadline}` : "no deadline", c.note].filter(Boolean).join(" · ")}`,
    ...(c.url ? [`   ${c.url}`] : [])].join("\n");
  const head = `${i + 1}. ${c.clientName ?? c.client}: ${c.title}`;
  const room = LIMIT - 200 - tail.length; // a long title is cut; the figure, deadline and link always stay
  return `${head.length > room ? `${head.slice(0, room - 1)}…` : head}\n${tail}`;
};

/** firm: { name, reviewerFirst }. Telegram-sized messages split between catches, each with the keys it carries. */
export function nightlyMessages(catches, firm) {
  if (!catches.length) return [];
  const n = catches.length, out = [];
  const head = `${firm.name} nightly watch: ${n} new catch${n === 1 ? "" : "es"} for ${firm.reviewerFirst} to review before any client hears.`;
  let msg = { message: head, ids: [] };
  catches.forEach((c, i) => {
    const e = entry(c, i);
    if (msg.message.length + 1 + e.length > LIMIT) { out.push(msg); msg = { message: `${firm.name} nightly watch (continued):`, ids: [] }; }
    msg.message += `\n${e}`;
    msg.ids.push(c.key);
  });
  return [...out, msg];
}

/** The ack body once Telegram returned a result for every built message; null otherwise, so nothing is acked. */
export function ackBody(built, sentCount) {
  const msgs = built.filter((b) => b.message);
  if (!msgs.length || sentCount !== msgs.length) return null;
  return { batch: msgs[0].batch, ids: msgs.flatMap((b) => b.ids) };
}
