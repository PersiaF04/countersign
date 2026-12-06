export const ALLOWED_CHAT_ID = "TEST_CHAT_ID";
const VALID_CMDS = new Set(["queue", "case", "held"]);

export function gbp(pence) {
  const n = Number(pence) || 0;
  const s = (Math.abs(Math.round(n)) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? "-£" : "£") + s;
}

export function parseCommand(text) {
  const m = String(text ?? "").trim().match(/^\/([a-z]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const cmd = m[1].toLowerCase();
  return VALID_CMDS.has(cmd) ? { cmd, arg: (m[2] ?? "").trim() } : null;
}

// `allowed` is the ALLOWED_CHAT_IDS allow-list (#280): comma-separated chat ids, or an array of them.
export function isAllowed(chatId, allowed = ALLOWED_CHAT_ID) {
  if (chatId == null || allowed == null) return false;
  const id = String(chatId).trim();
  const list = (Array.isArray(allowed) ? allowed : String(allowed).split(",")).map((a) => String(a).trim());
  return id !== "" && list.includes(id);
}

// Telegram router gate: an allowed chat's message passes through; any other chat gets one fixed line, nothing else.
export const NOT_A_REVIEWER = "This bot only answers its firm's reviewers.";
export const gateChat = (msg = {}, allowed = ALLOWED_CHAT_ID) => isAllowed(msg.chatId, allowed)
  ? { ...msg, allowed: true }
  : { chatId: msg.chatId ?? null, allowed: false, text: NOT_A_REVIEWER };

const isHeld = (c) => c.status === "on-hold" || (Array.isArray(c.alerts) && c.alerts.length > 0);
const fmtAlert = (a) => (a.amount_pence != null ? `${a.title} (${gbp(a.amount_pence)})` : a.title);
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const byUrgency = (a, b) =>
  Number(isHeld(b)) - Number(isHeld(a)) ||
  (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
  (b.atRisk_pence ?? 0) - (a.atRisk_pence ?? 0);

export function formatQueue(cases = []) {
  if (!cases.length) return "Queue empty.";
  const sorted = [...cases].sort(byUrgency);
  const heldCount = sorted.filter(isHeld).length;
  const lines = sorted.map((c) => {
    const tag = isHeld(c) ? "[HELD]" : c.status === "decided" ? "[DECIDED]" : "[REVIEW]";
    const meta = [...(c.atRisk_pence ? [gbp(c.atRisk_pence)] : []), ...(c.due ? [`due ${c.due}`] : [])];
    return `${tag} ${c.client.name} — ${c.title}${meta.length ? ` (${meta.join(", ")})` : ""}`;
  });
  return [`Queue (${sorted.length} cases, ${heldCount} held):`, ...lines].join("\n");
}

export function formatCase(cases = [], arg = "") {
  const q = norm(arg);
  if (!q) return "Usage: /case <client>";
  const tokens = q.split(" ");
  const matches = cases.filter((c) => {
    const hay = norm(`${c.client?.id ?? ""} ${c.client?.name ?? ""} ${c.client?.contact ?? ""} ${c.id ?? ""}`);
    return hay.includes(q) || tokens.every((t) => hay.includes(t));
  });
  if (!matches.length) return `No cases matching "${String(arg).trim()}".`;
  return matches.sort(byUrgency).map((c) => {
    const parts = [`${c.client.name} — ${c.title} [${c.status}]`];
    if (c.headline) parts.push(c.headline);
    if (c.alerts?.length) parts.push(`Held: ${c.alerts.map(fmtAlert).join("; ")}`);
    else if (c.atRisk_pence) parts.push(`At risk: ${gbp(c.atRisk_pence)}`);
    if (c.due) parts.push(`Due: ${c.due}`);
    if (c.url) parts.push(c.url);
    return parts.join("\n");
  }).join("\n\n");
}

export function formatHeld(cases = []) {
  const held = cases.filter(isHeld).sort(byUrgency);
  if (!held.length) return "No held cases.";
  const casePence = (c) => (c.alerts?.length ? c.alerts.reduce((s, a) => s + (a.amount_pence ?? 0), 0) : (c.atRisk_pence ?? 0));
  const total = held.reduce((s, c) => s + casePence(c), 0);
  const lines = held.map((c) => {
    const detail = c.alerts?.length
      ? c.alerts.map(fmtAlert).join("; ")
      : c.atRisk_pence ? `${c.title} (${gbp(c.atRisk_pence)})` : c.title;
    return `- ${c.client.name}: ${detail}`;
  });
  return [`Held (${held.length}${total ? `, ${gbp(total)}` : ""}):`, ...lines].join("\n");
}
