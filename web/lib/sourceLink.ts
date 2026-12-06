// Source links (#297): only the bundled sample pack's files open on GitHub; another pack's (engine `pack` id) are text.
export const SAMPLE_PACK = "keane-keith";
const REPO = "https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/";

export function sourceUrl(s: { file?: string; pack?: string; row?: unknown; line?: number }): string | null {
  if (!s.file || (s.pack ?? SAMPLE_PACK) !== SAMPLE_PACK) return null;
  return REPO + encodeURI(s.file) + (typeof s.row === "number" ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
}

export function foreignFiles(raw: unknown): string[] { // per source, so a mixed build keeps its sample links
  const out: string[] = [];
  JSON.stringify(raw ?? null, (_k, v) => (v?.pack && v.pack !== SAMPLE_PACK && typeof v.file === "string" && out.push(v.file), v));
  return out;
}
