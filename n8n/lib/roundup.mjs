// Friday roundup: one summary per client, built only from the text the reviewer signed. No new figures.

const hasText = (i) => typeof i?.text === "string" && i.text.trim() !== "";

const DAY_MS = 86400000;

/** Decisions-log rows from the last 7 days that carry signed text (action approve).
 *  Nothing without text reaches a client. Rows may predate client_id/case_id columns. */
export function weekSignedItems(rows, weekEndISO) {
  const end = Date.parse(weekEndISO);
  const start = end - 7 * DAY_MS;
  return (rows ?? [])
    .filter((r) => r && r.action === 'approve' && hasText(r))
    .filter((r) => { const t = Date.parse(r.at); return !Number.isNaN(t) && t > start && t <= end; })
    .map((r) => ({ client: { id: r.client_id ?? 'unknown', name: r.client_id ?? 'client' }, item: r.case_id ?? r.item ?? '', text: r.text.trim(), at: r.at }));
}

/** Group signed items by client id, first-seen order. Items with no client id are dropped. */
export function groupByClient(signedItems) {
  const groups = new Map();
  for (const item of signedItems ?? []) {
    const id = item?.client?.id;
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, { client: item.client, items: [] });
    groups.get(id).items.push(item);
  }
  return [...groups.values()];
}

/** Compose the client's roundup from signed `text` fields verbatim; null if nothing signed has text.
 *  `chat_id` is the client's own test chat (`client.test_chat_id`), else the TEST_CLIENT_CHAT_ID placeholder. */
export function buildSummary(client, items, signOff = "Thanks") {
  const signed = (items ?? []).filter(hasText);
  if (!signed.length) return null;
  const greeting = client.contact ? `Hi ${client.contact},` : "Hi,";
  const message = [greeting, "", "This week's signed-off items:", ...signed.map((i) => `- ${i.text}`), "", signOff].join("\n");
  const chat_id = client.test_chat_id ?? "TEST_CLIENT_CHAT_ID";
  return { client_id: client.id, chat_id, name: client.name, contact: client.contact, count: signed.length, message };
}
