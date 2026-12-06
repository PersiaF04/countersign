"""Steamline offer: deterministic parse of the forwarded email, with field checks."""
import hashlib
import re
from datetime import datetime
from email.utils import parsedate_to_datetime

from engine.paths import PACK
from engine.sources import read_eml

STEAMLINE = "this-week/larkhall/email/2026-12-01_1830_fwd_steamline_supply.eml"
MONTH = r"(?:January|February|March|April|May|June|July|August|September|October|November|December)"
WORDS = {"one": 1, "two": 2, "three": 3, "six": 6, "twelve": 12, "ten": 10}


def _find(pattern, text):
    m = re.search(pattern, text, re.I | re.S)
    return m.group(1) if m else None


def _day(found, sent: str):
    """'11 January' or '11 January 2028' as ISO; without a year, the first such day on or after `sent` (ISO)."""
    parts = (found or "").split()
    try:
        d = datetime.strptime(f"{parts[0]} {parts[1]} {parts[2] if len(parts) > 2 else sent[:4]}", "%d %B %Y").date()
    except (ValueError, IndexError):
        return None
    return (d.replace(year=d.year + 1) if len(parts) == 2 and d.isoformat() < sent else d).isoformat()


def offer_terms(text: str, source: dict, sent: str) -> dict:
    """Terms from an offer email's plain text sent on `sent` (ISO), each with a field check citing `source`;
    failed fields in needs_person. A date without a year is the next one after the email (after the original's
    Date line when the offer is forwarded)."""
    t = text.replace("\r\n", "\n").replace("=\n", "")
    head = re.search(r"-{5,} ?Forwarded message ?-{5,}\n(.*?)(?:\n\s*\n|$)", t, re.I | re.S)  # only its header block
    fwd = head and re.search(r"^\s*Date:\s+\w+,\s+(\d{1,2}\s+[a-z]{3})[a-z]*\s+(\d{4})", head[1], re.I | re.M)
    if fwd:  # a quoted older email's Date line elsewhere in the body is not the offer's
        sent = datetime.strptime(f"{fwd[1]} {fwd[2]}", "%d %b %Y").date().isoformat()
    kg = _find(r"about\s+([\d,]+)\s*kg\s+a\s+month", t)
    start = _find(rf"from\s+(\d{{1,2}}\s+{MONTH}(?:\s+\d{{4}})?)", t)
    days = _find(r"terms are\s+(\d+)\s+days", t)
    months = _find(r"(\d+)-month agreement", t)
    reply = _find(rf"by\s+(\d{{1,2}}\s+{MONTH}(?:\s+\d{{4}})?)", t)
    fixed = bool(re.search(r"price fixed for the year", t, re.I))
    offer = {
        "kg_per_month": int(kg.replace(",", "")) if kg else None,
        "start": _day(start, sent),
        "payment_days": int(days) if days else None,
        "months": int(months) if months else None,
        "price_fixed": fixed,
        "reply_by": _day(reply, sent),
    }
    evidence = {"kg_per_month": f"about {kg} kg a month", "start": f"from {start}",
                "payment_days": f"Our terms are {days} days from invoice", "months": f"a {months}-month agreement",
                "price_fixed": "a price fixed for the year", "reply_by": f"by {reply}"}
    checks = []
    for field, value in offer.items():
        ok = value not in (None, False) if field != "price_fixed" else fixed
        if field == "kg_per_month" and value:
            ok = 100 <= value <= 20000
        if field == "payment_days" and value:
            ok = 0 < value <= 180
        checks.append({"field": field, "ok": bool(ok), "evidence": evidence[field],
                       "source": source})
    offer["checks"] = checks
    offer["needs_person"] = [c["field"] for c in checks if not c["ok"]]
    return offer


def parse_offer(rel: str = STEAMLINE) -> dict:
    mail = read_eml(rel)
    sent = parsedate_to_datetime(mail["date"]).date().isoformat()
    offer = offer_terms(mail["text"], {"file": rel, "message_id": mail["message_id"]}, sent)
    offer["fingerprint"] = hashlib.sha256((PACK / rel).read_bytes()).hexdigest()[:16]
    offer["source"] = {"file": rel, "message_id": mail["message_id"]}
    return offer
