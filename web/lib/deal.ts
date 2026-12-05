// Types mirroring engine/CONTRACT.md (deal.json). Money is integer pence; dates ISO YYYY-MM-DD.
export interface Source {
  file: string;
  row?: number;
  page?: number;
  line?: number;
  message_id?: string;
  cell?: string;
  excerpt?: string;
}
export interface Figure {
  id: string;
  label: string;
  pence: number;
  display: string;
  sources: Source[];
  how?: string;
}
export interface Rule { name: string; url: string }
export interface Alert {
  id: string;
  severity: string;
  title: string;
  detail: string;
  amount?: Figure;
  action?: string;
  rule?: Rule;
  sources?: Source[];
  [key: string]: unknown;
}
export interface Offer {
  kg_per_month: number;
  start: string;
  payment_days: number;
  months: number;
  price_fixed: boolean;
  reply_by: string;
  checks?: { field: string; ok: boolean; evidence: string }[];
  [key: string]: unknown;
}
export interface Deal {
  client: string;
  trigger?: { chat_line: string; source?: unknown; email?: { file: string } };
  offer: Offer;
  alerts: Alert[];
  verdict: { answer: string; conditions: string[]; figures: Figure[] };
  series: {
    dates: string[];
    without_deal: number[];
    with_deal: number[];
    low_point: { date: string; pence: number; series: string };
  };
  figures: Figure[];
  assumptions?: { id: string; label: string; value: number; editable: boolean; known: boolean; note?: string }[];
  cant_tell?: string[];
  question_for_maya?: { text: string; why: string };
  flags?: { id: string; title: string; detail: string; rule?: Rule; sources?: Source[] }[];
}
