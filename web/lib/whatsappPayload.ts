// Inbound WhatsApp payload parsing for /api/whatsapp. Twilio sends form-urlencoded bodies;
// some test harnesses POST JSON with the same field names (or lowercase/snake_case variants).

export interface WhatsAppFields { From: string; Body: string; NumMedia: number; MediaUrl0: string; MediaContentType0: string }
export type ParsedPayload =
  | { ok: true; kind: "form" | "json"; params: Record<string, string>; fields: WhatsAppFields }
  | { ok: false; status: number; error: string };

const CANONICAL = ["From", "Body", "NumMedia", "MediaUrl0", "MediaContentType0"] as const;
const keyOf = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

function fieldsFrom(params: Record<string, string>): WhatsAppFields {
  const byKey = new Map(Object.entries(params).map(([k, v]) => [keyOf(k), v]));
  const get = (name: (typeof CANONICAL)[number]) => params[name] ?? byKey.get(keyOf(name)) ?? "";
  const n = Number(get("NumMedia") || 0);
  return {
    From: get("From"),
    Body: get("Body"),
    NumMedia: Number.isFinite(n) ? n : 0,
    MediaUrl0: get("MediaUrl0"),
    MediaContentType0: get("MediaContentType0"),
  };
}

/** `params` are the raw received pairs (what Twilio signs); `fields` are normalised. */
export function parsePayload(contentType: string | null, raw: string): ParsedPayload {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (type === "" || type === "application/x-www-form-urlencoded") {
    const params = Object.fromEntries(new URLSearchParams(raw));
    return { ok: true, kind: "form", params, fields: fieldsFrom(params) };
  }
  if (type === "application/json" || type.endsWith("+json")) {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return { ok: false, status: 400, error: "invalid JSON body" };
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, error: "JSON body must be an object" };
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(body)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") params[k] = String(v);
    }
    return { ok: true, kind: "json", params, fields: fieldsFrom(params) };
  }
  return { ok: false, status: 415, error: `unsupported content-type: ${type}` };
}
