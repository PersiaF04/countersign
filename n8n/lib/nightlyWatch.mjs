// Nightly watch (#215): one reviewer message listing the engine's new catches (new_catches.json).
// Figures are printed exactly as the engine wrote them (`gbp`); nothing is recomputed here.

/** The catches in one HTTP item: n8n splits a JSON array into one item per catch; a whole array also works. */
export const newCatches = (body) => (Array.isArray(body) ? body : [body]).filter((c) => c && c.id);

/** firm: { name, reviewerFirst }. Null when there is nothing new, so nothing is sent. */
export function nightlyMessage(catches, firm) {
  if (!catches.length) return null;
  return [
    `${firm.name} nightly watch: ${catches.length} new catch${catches.length === 1 ? "" : "es"} for ${firm.reviewerFirst} to review before any client hears.`,
    ...catches.map((c, i) => [
      `${i + 1}. ${c.clientName ?? c.client}: ${c.title}`,
      `   ${[c.gbp, c.deadline ? `deadline ${c.deadline}` : "no deadline"].filter(Boolean).join(" · ")}`,
      ...(c.url ? [`   ${c.url}`] : []),
    ].join("\n")),
  ].join("\n");
}
