// Receipt drop-off → POST /api/intake (#330): build the form fields the route expects from the router's message and
// the checked model read, then summarise the intake response for the reviewer's approve/reject. Money in integer pence only;
// the engine proposes, nothing is filed until the reviewer's answer reaching /api/decisions.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function gbp(pence) {
  const n = Number(pence) || 0;
  const s = (Math.abs(Math.round(n)) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? "-£" : "£") + s;
}

// The read the engine can act on: a real amount, a date it can use, and the supplier named in the message caption.
// Without a supplier the read can't be trusted to match, so the file goes in unread.
export function intakeReadJson(read, supplier) {
  const r = typeof read === "string"
    ? (() => { const m = read.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } })()
    : read;
  const s = String(supplier ?? "").trim().slice(0, 200);
  if (!r || typeof r !== "object" || !Number.isSafeInteger(r.amount_pence) || r.amount_pence <= 0) return "";
  if (r.date !== null && (typeof r.date !== "string" || !DAY.test(r.date))) return "";
  if (!s) return "";
  return JSON.stringify({ amount_pence: r.amount_pence, date: r.date ?? null, supplier: s, replayed: false });
}

// Who sent it on the channel, for the intake audit row: the Telegram sender, falling back to the chat.
export function intakeSender(msg = {}) {
  const from = msg.from || {};
  const who = from.username || [from.first_name, from.last_name].filter(Boolean).join(" ");
  return String(who || msg.from?.id || msg.chat?.id || "telegram").slice(0, 200);
}

// message.date is unix seconds; anything unreadable becomes now.
export function intakeReceivedAt(msg = {}, now = new Date()) {
  const d = new Date(Number(msg.date) * 1000);
  return Number.isNaN(d.getTime()) ? now.toISOString() : d.toISOString();
}

// The decisions item the web consumer writes for the same proposal: receipt:<file id>.<date>.<pence>.<slug(payee)>.
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "line";
export function decisionItem(res) {
  const m = res?.proposal?.match;
  return m ? `receipt:${res.id}.${m.bank_line.date}.${m.bank_line.pence}.${slug(m.bank_line.payee)}` : "";
}

// One summary of the intake response: a proposed match asks the reviewer to file it; anything else is told honestly.
export function intakeSummary(res) {
  const m = res?.proposal?.match;
  if (m) {
    const { date, payee, pence } = m.bank_line;
    return {
      hasMatch: true,
      decisionItem: decisionItem(res),
      approveText: `Receipt filed to intake. Proposed match: ${date} · ${payee} ${gbp(pence)} (${m.confidence} confidence) — ${m.reason} Mark the receipt received?`,
      storedText: "",
    };
  }
  const where = res?.proposal ? `${res.proposal.client} (${res.proposal.kind})` : "";
  const storedText = !res || res.error ? `The receipt could not be stored${res?.error ? `: ${res.error}` : " — intake failed"}. Nothing was filed.`
    : res.duplicate ? "That receipt is already on file — it was not stored twice. Nothing to do."
    : `Receipt stored${where ? ` in ${where}` : ""} — no bank line matched, so it waits for your review.`;
  return { hasMatch: false, decisionItem: "", approveText: "", storedText };
}

// The WhatsApp sender's reply line: they get told what happened to their file, never the reviewer's internals.
export function intakeReply(res) {
  const m = res?.proposal?.match;
  if (m) return `Got it — filed for review. It looks like a match for ${m.bank_line.date} · ${m.bank_line.payee} ${gbp(m.bank_line.pence)} (${m.confidence} confidence); the reviewer confirms before anything is logged.`;
  if (!res || res.error) return "Couldn't store that file — nothing was filed. Try sending it again, or drop it on the upload page.";
  if (res.duplicate) return "Already on file — it wasn't stored twice.";
  return "Got it — filed for the firm's review.";
}

// The reviewer's line for a stored channel receipt: a proposed match names the bank line and waits on the
// client's Receipts tab; anything else sat in the intake inbox, which has no list — so the reviewer is told.
// Duplicates and failures return "" — the sender was told, there is nothing new to review.
export function reviewerNote(res, channel = "A channel") {
  if (!res || res.error || res.duplicate || !res.id) return "";
  const m = res?.proposal?.match;
  if (m) {
    const { date, payee, pence } = m.bank_line;
    return `${channel} receipt stored — proposed match ${date} · ${payee} ${gbp(pence)} (${m.confidence} confidence). It is on the client's Receipts tab awaiting your review.`;
  }
  return `${channel} receipt stored without a bank match — it is in the intake inbox for routing.`;
}

// Email gate (#226): normalise an Email Trigger (IMAP) item — `from` may be a string or the
// resolved {text, value:[{address}]} shape. `attachmentMime` is the first attachment's MIME type
// (binary doesn't reach json); a receipt is a photo or PDF. The allow-list follows the
// WHATSAPP_ALLOWED convention: comma-separated fragments matched inside the sender, or an empty
// list when the mailbox itself is the gate (a dedicated receipts address).
export function emailReceiptGate(email = {}, allowed = "", attachmentMime = null) {
  const f = email.from ?? email.From;
  const from = String(typeof f === "string" ? f : f?.text ?? f?.value?.[0]?.address ?? "").trim().slice(0, 200);
  const list = String(allowed ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = list.length === 0 || list.some((a) => from.includes(a));
  const mime = String(attachmentMime ?? "");
  const date = new Date(email.date ?? email.Date ?? Date.now());
  return {
    sender: from || "email",
    ok,
    hasReceipt: ok && /^(image\/|application\/pdf$)/.test(mime),
    mimeType: mime,
    subject: String(email.subject ?? email.Subject ?? "").trim().slice(0, 200),
    receivedAt: Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString(),
  };
}
