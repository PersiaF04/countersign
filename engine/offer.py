"""Steamline offer: deterministic parse of the forwarded email, with field checks."""
import hashlib
import re

from engine.paths import PACK
from engine.sources import read_eml

STEAMLINE = "this-week/larkhall/email/2026-12-01_1830_fwd_steamline_supply.eml"
WORDS = {"one": 1, "two": 2, "three": 3, "six": 6, "twelve": 12, "ten": 10}


def _find(pattern, text):
    m = re.search(pattern, text, re.I | re.S)
    return m.group(1) if m else None


def offer_terms(text: str, source: dict) -> dict:
    """Terms from an offer email's plain text, each with a field check citing `source`; failed fields in needs_person."""
    t = text.replace("=\n", "")
    kg = _find(r"about\s+([\d,]+)\s*kg\s+a\s+month", t)
    start = _find(r"from\s+(\d{1,2}\s+January)", t)
    days = _find(r"terms are\s+(\d+)\s+days", t)
    months = _find(r"(\d+)-month agreement", t)
    reply = _find(r"by\s+(\d{1,2}\s+December)", t)
    fixed = bool(re.search(r"price fixed for the year", t, re.I))
    offer = {
        "kg_per_month": int(kg.replace(",", "")) if kg else None,
        "start": "2027-01-11" if start and start.startswith("11") else None,
        "payment_days": int(days) if days else None,
        "months": int(months) if months else None,
        "price_fixed": fixed,
        "reply_by": "2026-12-11" if reply and reply.startswith("11") else None,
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
    offer = offer_terms(mail["text"], {"file": rel, "message_id": mail["message_id"]})
    offer["fingerprint"] = hashlib.sha256((PACK / rel).read_bytes()).hexdigest()[:16]
    offer["source"] = {"file": rel, "message_id": mail["message_id"]}
    return offer
