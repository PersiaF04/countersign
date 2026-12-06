import type { Source } from "../../lib/deal";

/** "file · row 77": where a figure came from, in the pack's own terms. */
export function sourceLabel(s: Source) {
  const at = s.row !== undefined ? `row ${s.row}` : s.cell ? `cell ${s.cell}` : s.line !== undefined ? `line ${s.line}` : s.page !== undefined ? `page ${s.page}` : "";
  return [s.file.split("/").pop(), at].filter(Boolean).join(" · ");
}

export default function SourceChip({ source, more = 0 }: { source: Source; more?: number }) {
  return (
    <span title={sourceLabel(source)} className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-line px-2 py-0.5 font-mono text-mono text-muted">
      <span className="truncate">{sourceLabel(source)}</span>
      {more > 0 && <span className="shrink-0">+{more}</span>}
    </span>
  );
}
