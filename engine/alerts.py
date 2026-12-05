"""Payee-change check: a supplier email that changes bank details from an unknown domain."""
from pathlib import Path

from engine.bank import PACK
from engine.sources import read_eml, read_ubl

EMAIL_DIR = "clients/larkhall/email"


def bluebell_phish() -> dict | None:
    mails = [read_eml(f"{EMAIL_DIR}/{p.name}") for p in sorted((PACK / EMAIL_DIR).glob("*.eml"))]
    bills = [read_ubl(f"clients/larkhall/bills/e-invoices/{p.name}")
             for p in sorted((PACK / "clients/larkhall/bills/e-invoices").glob("*.xml"))]
    known_accounts = {(b["sort_code"], b["account"]) for b in bills}
    bluebell = [m for m in mails if "bluebell" in m["from"].lower()]
    domains = {}
    for m in bluebell:
        domains[m["domain"]] = domains.get(m["domain"], 0) + 1
    for m in bluebell:
        if "bank details" not in m["subject"].lower():
            continue
        known = max((d for d in domains if d != m["domain"]), key=domains.get, default=None)
        target = next((b for b in bills if b["id"] in m["text"]), None)
        if not target:
            continue
        return {
            "id": "phish.bluebell", "severity": "red",
            "title": "Possible fake supplier email: Bluebell bank details 'changed'",
            "detail": (f"Sent from {m['domain']}, but Bluebell's other emails come from {known}. "
                       f"It asks for {target['id']} ({target['due']}) to be paid to a new account; "
                       f"Bluebell's invoices name sort code {target['sort_code']} account {target['account']}."),
            "invoice": target["id"], "due": target["due"], "payable_pence": target["payable_pence"],
            "known_accounts": sorted(f"{s} {a}" for s, a in known_accounts),
            "action": "Payment on hold. Phone Bluebell on their known number (020 7946 0320) before paying.",
            "rule": {"name": "NCSC: business email compromise / payment diversion",
                     "url": "https://www.ncsc.gov.uk/guidance/business-email-compromise"},
            "sources": [m["source"], target["source"]],
        }
    return None
