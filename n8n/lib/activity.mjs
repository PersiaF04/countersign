// Activity feed: normalise one posted event into an Activity table row.
// `now` is passed in by the adapter ($now); unknown kinds are clamped to `note`.
export const KINDS = ['decision', 'delivery', 'chase', 'alert', 'note'];
export const SOURCE = 'webhook countersign-activity';

export function toRow(item, now) {
  const it = item && typeof item === 'object' ? item : {};
  const kind = KINDS.includes(it.kind) ? it.kind : 'note';
  const at = typeof it.at === 'string' && !Number.isNaN(Date.parse(it.at)) ? it.at : now;
  const source = typeof it.source === 'string' && it.source.trim() ? it.source : SOURCE;
  return { kind, text: typeof it.text === 'string' ? it.text : '', at, source };
}
