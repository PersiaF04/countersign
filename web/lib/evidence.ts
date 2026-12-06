// The files a case's decision rests on, as chips beside the sign-off button: one per file, ask first.
import type { Source } from "./deal";
import type { Case } from "./cases";

export type EvidenceChip = { kind: string; name: string; file: string; sources: Source[] };

const tidy = (s: string) => s.replace(/^\d{4}-\d{2}-\d{2}_\d{4}_/, "").replace(/_+/g, " ").trim();

export function chipLabel(file: string): { kind: string; name: string } {
  const parts = file.split("/");
  const base = parts.at(-1) ?? file;
  const dir = parts.at(-2) ?? "";
  const ext = base.includes(".") ? base.split(".").pop()!.toLowerCase() : "";
  const stem = base.slice(0, base.length - (ext ? ext.length + 1 : 0));
  if (/^whatsapp chat/i.test(dir) && ext === "txt") return { kind: "WhatsApp", name: dir.replace(/^WhatsApp Chat (with|-) /i, "") };
  if (dir === "transcripts") return { kind: "Voice note", name: stem.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? stem };
  if (ext === "eml") return { kind: "Email", name: tidy(stem) };
  if (ext === "jpg" || ext === "png") return { kind: "Photo", name: stem.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? stem };
  const area = dir ? dir[0].toUpperCase() + dir.slice(1).replace(/-/g, " ") + " " : "";
  return { kind: `${area}${ext.toUpperCase()}`.trim(), name: tidy(stem) };
}

export function evidenceChips(c: Case): EvidenceChip[] {
  const all: Source[] = [
    ...(c.ask.source ? [c.ask.source] : []),
    ...c.alerts.flatMap((a) => [...(a.sources ?? []), ...(a.amount?.sources ?? [])]),
    ...c.figures.flatMap((f) => f.sources ?? []),
  ];
  const byFile = new Map<string, Source[]>();
  for (const s of all) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  return [...byFile].map(([file, sources]) => ({ ...chipLabel(file), file, sources }));
}
