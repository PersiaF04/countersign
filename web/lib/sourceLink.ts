// Source links (#297): only the bundled sample pack's files open on GitHub; another pack's (engine `pack` id) are text.
export const SAMPLE_PACK = "keane-keith";
const REPO = "https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/";

export type Linkable = { file?: string; pack?: string; row?: unknown; line?: number };

export function sourceUrl(s: Linkable): string | null {
  if (!s.file || (s.pack ?? SAMPLE_PACK) !== SAMPLE_PACK) return null;
  return REPO + encodeURI(s.file) + (typeof s.row === "number" ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
}

/** The pack an engine output was built from, when it is not the sample's. */
export function foreignPack(raw: unknown): string | undefined {
  const ids = [...JSON.stringify(raw ?? null).matchAll(/"pack":"([^"]*)"/g)].map((m) => m[1]);
  return ids.find((p) => p !== SAMPLE_PACK);
}
