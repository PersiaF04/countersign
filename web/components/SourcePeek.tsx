// Hover/focus preview of a figure's first source excerpt. Parent needs `group relative`.
import type { Source } from "../lib/deal";

export default function SourcePeek({ sources }: { sources: Source[] }) {
  const s = sources.find((x) => x.excerpt) ?? sources[0];
  if (!s) return null;
  return (
    <span aria-hidden="true" className="source-peek pointer-events-none absolute inset-x-0 top-full z-10 mt-1 rounded-[5px] border border-line bg-[#0a0c0f] px-2 py-1.5 text-left font-mono text-[10.5px] leading-snug text-[#ccc] shadow-lg">
      <span className="block truncate text-muted">{s.file.split("/").pop()}{sources.length > 1 ? ` +${sources.length - 1}` : ""}</span>
      {s.excerpt && <span className="line-clamp-2 block text-ink">{s.excerpt}</span>}
    </span>
  );
}
