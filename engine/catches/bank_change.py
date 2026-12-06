"""Bank-details change (payment diversion, #213). Messages are {"from", "date", "text", "source"} in the order
received; known_payees maps a supplier key to {"name", "domains", "accounts" ("12-34-56 12345678" or an IBAN
without spaces), "phone", "invoices": {id: {"pence", "due", "sources"}}} from past bank lines and invoices.
Red: new details for a known supplier from an unusual domain or a first-time sender. Amber: new details from
the usual sender, or change wording with no account identifier. Message text is data, only searched."""
import re
from email.utils import parseaddr

WORDING = re.compile(r"\b(new|chang\w*|updat\w*|amended|switch\w*)\b[^.]{0,40}?\b(bank|banking|account|payment)\s+"
                     r"(details|account|information)|\b(bank|banking|account|payment)\s+details\s+(have|has)\s+"
                     r"(now\s+)?(changed|been\s+updated|updated|moved)", re.I)
NEGATION = re.compile(r"\b(no|not|never|unchanged)\b|n't", re.I)
SORT = re.compile(r"Sort\s*Code:?\s*(\d\d-\d\d-\d\d)", re.I)
ACCOUNT = re.compile(r"Account(?:\s+Number|\s+No\.?)?:?\s*(\d{8})\b", re.I)
IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b")
RULE = {"name": "Verify by phoning a number already on file, never one in the email (NCSC: payment diversion)",
        "url": "https://www.ncsc.gov.uk/guidance/business-email-compromise"}


def accounts_in(text: str) -> list[str]:
    """Account identifiers in the text: "sort account" pairs, then IBANs without spaces."""
    sc, ac = SORT.search(text), ACCOUNT.search(text)
    pair = [f"{sc.group(1)} {ac.group(1)}"] if sc and ac else []
    return pair + [m.group(0).replace(" ", "") for m in IBAN.finditer(text)]


def asks_change(text: str) -> bool:
    """Change wording, unless negated just before it ("our bank details have not changed")."""
    return any(not NEGATION.search(text[max(0, m.start() - 25):m.start()] + m.group(0)) for m in WORDING.finditer(text))


def _payee(msg: dict, sender: str, known_payees: dict):
    name, domain = parseaddr(msg["from"])[0].casefold(), sender.split("@")[-1]
    for key, p in known_payees.items():
        word = p["name"].casefold()
        if word in name or word in domain or domain in p["domains"] or any(i in msg["text"] for i in p["invoices"]):
            return key, p
    return None, None


def bank_change(messages: list[dict], known_payees: dict) -> list[dict]:
    alerts, seen = [], set()
    for msg in messages:
        sender = parseaddr(msg["from"])[1].lower()
        first, text = sender not in seen, msg["text"]
        seen.add(sender)
        key, p = _payee(msg, sender, known_payees)
        found, wording = accounts_in(text), asks_change(text)
        new = [a for a in found if not p or a not in p["accounts"]]
        if not (wording or (p and new)) or (found and not new):
            continue
        who = p["name"].title() if p else "the sender"
        unusual = p and (sender.split("@")[-1] not in p["domains"] or first)
        red = bool(new and unusual)
        inv = next((i for i in (p or {}).get("invoices", {}) if i in text), None)
        bill = p["invoices"][inv] if inv else {}
        held = f" Hold {inv} (£{bill['pence'] / 100:,.2f}) until then." if inv else ""
        alerts.append({
            "id": f"bank_change.{key or sender}", "kind": "bank_change", "severity": "red" if red else "amber",
            "title": f"{who.capitalize()} asks to be paid to {'new bank details' if new else 'changed bank details'}",
            "detail": (f"{sender} {'is not a usual address for ' + who if unusual else 'writes'}; new details: "
                       f"{', '.join(new) or 'none given'}; on record: {', '.join((p or {}).get('accounts', [])) or 'none'}."
                       f" Phone {who} on a number already on file, never one in the email.{held}"),
            "action": f"Phone {who} on a number already on file", "pence": bill.get("pence"),
            "deadline": bill.get("due"), "rule": RULE, "sources": [msg["source"]] + bill.get("sources", []),
            "supplier": key, "invoice": inv, "sender": sender, "new_account": new[0] if new else None,
            "known_phone": (p or {}).get("phone"),
        })
    return alerts
