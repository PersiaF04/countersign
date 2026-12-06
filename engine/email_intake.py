"""Inbound email, provider-agnostic (#227): parse an .eml, route it to a client, store it and its attachments.

Body text is data, never instructions: it is only searched for phishing signals and kept as an excerpt.
An email no rule routes goes to the reviewer's inbox (client INBOX); the engine never guesses a client.
"""
import email
import html
import re
from dataclasses import dataclass, field
from email import policy
from hashlib import sha256
from email.utils import getaddresses, parseaddr

from engine.catches.bank_change import bank_change
from engine.intake import _put, intake

INBOX = "_inbox"
FWD = re.compile(r"-{5,} ?Forwarded message ?-{5,}(.*)", re.S | re.I)


@dataclass
class Email:
    sender: str
    to: list[str]
    subject: str
    date: str
    message_id: str
    text: str
    attachments: list[tuple[str, str, bytes]] = field(default_factory=list)  # (filename, content type, bytes)
    original_sender: str = ""  # of a forwarded message, else ""
    original_date: str = ""


def _addr(value) -> str:
    return parseaddr(str(value or ""))[1].lower()


def _text(msg) -> str:
    body = msg.get_body(preferencelist=("plain", "html"))
    if body is None:
        return ""
    text = body.get_content()
    if body.get_content_subtype() == "html":
        text = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", text)
        text = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|li|h\d)\s*>", "\n", text)  # keep lines: forwarded headers need them
        text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    return text.strip()


def parse_eml(raw: bytes) -> Email:
    msg = email.message_from_bytes(raw, policy=policy.default)
    to = [a.lower() for _, a in getaddresses([str(v) for h in ("To", "Cc", "Delivered-To", "X-Original-To")
                                              for v in msg.get_all(h, [])]) if a]
    e = Email(_addr(msg["From"]), to, str(msg["Subject"] or ""), str(msg["Date"] or ""),
              str(msg["Message-ID"] or "").strip(), _text(msg))
    for part in msg.walk():
        if part.get_content_type() == "message/rfc822" and not e.original_sender:
            inner = part.get_payload()[0]
            e.original_sender, e.original_date = _addr(inner["From"]), str(inner["Date"] or "")
            e.text = (e.text + "\n" + _text(inner)).strip()
        elif part.get_filename() and part.get_content_maintype() != "multipart":
            e.attachments.append((part.get_filename(), part.get_content_type(), part.get_payload(decode=True) or b""))
    fwd = FWD.search(e.text)
    if fwd and not e.original_sender:
        head = fwd.group(1)
        m, d = re.search(r"^\s*From:\s*(.+)$", head, re.M), re.search(r"^\s*Date:\s*(.+)$", head, re.M)
        e.original_sender, e.original_date = (_addr(m.group(1)) if m else ""), (d.group(1).strip() if d else "")
    return e


def route(e: Email, firm_id: str, clients: list[dict], envelope=()) -> tuple[str | None, str]:
    """(client id, reason): `<firm>+<client>@` plus-address first, then the original sender against client `emails`.

    `envelope` is the SMTP recipients the provider reported (#567), read only when no header carries a plus-address,
    so a Bcc'd message still routes. Only a `<firm>+<known client>@` address counts, as in the headers."""
    ids, tag = {c["id"] for c in clients}, firm_id.lower() + "+"
    for what, many, addrs in (("plus address", "plus addresses", e.to),
                              ("envelope recipient", "envelope recipients", [a.lower() for a in envelope])):
        plus = sorted({a.split("@")[0][len(tag):] for a in addrs if a.startswith(tag)} & ids)
        if len(plus) == 1:
            return plus[0], f"{what} {tag}{plus[0]}"
        if plus:
            return None, f"ambiguous {many}: {', '.join(plus)}"
    for who in dict.fromkeys(x for x in (e.original_sender, e.sender) if x):
        domain = "@" + who.split("@")[-1]
        hits = sorted({c["id"] for c in clients for k in c.get("emails", []) if k.lower() in (who, domain)})
        if len(hits) == 1:
            return hits[0], f"known sender {who}"
        if hits:
            return None, f"ambiguous sender {who}: {', '.join(hits)}"
    return None, "unknown sender"


def flags(e: Email) -> list[str]:
    """No payees are known at intake, so change wording (not negated) is enough to flag for the reviewer."""
    msg = {"from": e.original_sender or e.sender, "date": e.original_date or e.date,
           "text": e.subject + "\n" + e.text, "source": {"message_id": e.message_id}}
    return ["bank_change"] if bank_change([msg], {}) else []


def ingest(store, firm_id: str, clients: list[dict], raw: bytes, read, envelope=()) -> dict:
    """Store the .eml as a message row (once per Message-ID or content) and each attachment through intake().

    `read(filename, data) -> dict` reads a routed attachment; an unrouted one is stored unread in INBOX."""
    e = parse_eml(raw)
    client_id, reason = route(e, firm_id, clients, envelope)
    cid = client_id or INBOX
    prior = next((r for r in store.rows(firm_id, cid, "message")
                  if e.message_id and r.fields.get("message_id") == e.message_id), None)
    fields = {"channel": "email", "message_id": e.message_id, "from": e.sender, "to": e.to, "subject": e.subject,
              "text": e.subject + "\n" + e.text, "date": e.date, "original_from": e.original_sender,
              "original_date": e.original_date,
              "route": reason, "attachments": [a[0] for a in e.attachments], "flags": flags(e),
              **({"envelope_to": list(envelope)} if envelope else {})}
    file_id = prior.file_id if prior else _put(store, firm_id, cid, raw, "message.eml", "message", fields)
    # A redelivery still runs every attachment (intake is idempotent), so one that failed last time is retried;
    # an attachment already read is not read again. They come from the archived email, never the redelivered bytes.
    if prior:
        e = parse_eml(store.open_file(firm_id, cid, file_id))
    have = {r.content_hash for r in store.rows(firm_id, cid, "document")}
    done = [intake(store, firm_id, cid, channel="email", file_bytes=data, filename=name,
                   read=read(name, data) if client_id and sha256(data).hexdigest() not in have else {"ok": False})
            for name, _, data in e.attachments]
    return {"client_id": client_id, "reason": reason, "file_id": file_id, "duplicate": bool(prior), "attachments": done}
