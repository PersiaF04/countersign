"""Pure mapping from Xero Accounting API JSON to evidence rows (#342): pence, ISO dates, and on every row
`source` {system: "xero", id, url, updated} plus `key` = id@UpdatedDateUTC, so an unchanged record maps the same."""
import json
import re
from dataclasses import replace
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from engine.catches.bank_change import normal_iban

GO = "https://go.xero.com"
XERO_ROOT = ".xero"  # the store folder synced rows live in: firm ids cannot contain a dot, so no firm or client collides
DOC_URL = {"ACCPAY": GO + "/AccountsPayable/View.aspx?InvoiceID=", "ACCREC": GO + "/AccountsReceivable/View.aspx?InvoiceID="}
SKIP = {"DELETED", "VOIDED"}  # Xero keeps these; they are not evidence of money in or out
_MS = re.compile(r"^/Date\((-?\d+)([+-]\d{4})?\)/$")
_UK_BANK = re.compile(r"(\d{2})[- ]?(\d{2})[- ]?(\d{2})[ ,/-]*(\d{8})")


class XeroMappingError(ValueError):
    """A Xero record the engine will not map (another currency, an unknown Type)."""


def xero_datetime(v: str) -> datetime:
    """Xero's `/Date(1793664000000+0000)/` (ms since epoch, UTC) or an ISO string such as DateString."""
    m = _MS.match(v or "")
    if m:
        return datetime.fromtimestamp(int(m[1]) / 1000, tz=timezone.utc)
    d = datetime.fromisoformat(v)
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _updated(rec: dict) -> str:
    return xero_datetime(rec["UpdatedDateUTC"]).isoformat().replace("+00:00", "Z")


def _pence(v) -> int:
    return int((Decimal(str(v)) * 100).quantize(Decimal(1)))


def _currency(rec: dict, rid: str, base: str) -> None:
    code = rec.get("CurrencyCode") or base
    if code != base:
        raise XeroMappingError(f"Xero record {rid} is in {code}; only {base} books are supported, "
                               "so the sync stops rather than mix currencies")


def merge_pages(pages: list, collection: str, id_field: str) -> list:
    """Concatenate `collection` across pages (or an old snapshot plus a delta), one record per id, the
    one with the latest UpdatedDateUTC winning; first-seen order is kept."""
    out: dict = {}
    for page in pages:
        for rec in page.get(collection, []):
            old = out.get(rec[id_field])
            if old is None or xero_datetime(rec["UpdatedDateUTC"]) >= xero_datetime(old["UpdatedDateUTC"]):
                out[rec[id_field]] = rec
    return list(out.values())


def payee_bank(contact: dict | None) -> dict | None:
    """The contact's bank details: UK sort code + account when readable, else the raw text Xero holds."""
    c = contact or {}
    raw = (c.get("BankAccountDetails") or (c.get("BatchPayments") or {}).get("BankAccountNumber") or "").strip()
    m = _UK_BANK.fullmatch(raw)  # the whole field: digits inside an IBAN are not a UK account
    return {"sort_code": f"{m[1]}-{m[2]}-{m[3]}", "account": m[4]} if m else ({"raw": raw} if raw else None)


def bank_rows(txns: list, base: str = "GBP") -> list:
    """BankTransactions as Parsed (fields, locator, excerpt): RECEIVE* positive pence, SPEND* negative."""
    out = []
    for t in txns:
        rid, typ = t["BankTransactionID"], t["Type"]
        if t.get("Status") in SKIP:
            continue
        _currency(t, rid, base)
        if not typ.startswith(("RECEIVE", "SPEND")):
            raise XeroMappingError(f"Xero bank transaction {rid} has unknown Type {typ!r}")
        updated = _updated(t)
        p = _pence(t["Total"]) * (-1 if typ.startswith("SPEND") else 1)
        f = {"date": xero_datetime(t["Date"]).date().isoformat(), "pence": p,
             "payee": (t.get("Contact") or {}).get("Name", ""), "reference": t.get("Reference", ""),
             "type": typ, "reconciled": bool(t.get("IsReconciled")), "account": (t.get("BankAccount") or {}).get("Name", ""),
             "key": f"{rid}@{updated}", "source": {"system": "xero", "id": rid, "updated": updated,
                                                   "url": f"{GO}/Bank/ViewTransaction.aspx?bankTransactionID={rid}"}}
        out.append((f, rid, f"{f['date']} {f['payee'] or typ} {p / 100:.2f}"))
    return out


def document_rows(invoices: list, contacts: list = (), base: str = "GBP") -> list:
    """Invoices as Parsed rows: ACCPAY is a bill (supplier), ACCREC a sales invoice (customer)."""
    by_id = {c["ContactID"]: c for c in contacts}
    out = []
    for inv in invoices:
        rid, typ = inv["InvoiceID"], inv["Type"]
        if inv.get("Status") in SKIP:
            continue
        _currency(inv, rid, base)
        if typ not in DOC_URL:
            raise XeroMappingError(f"Xero invoice {rid} has unknown Type {typ!r}")
        contact = inv.get("Contact") or {}
        updated, due = _updated(inv), inv.get("DueDate")
        f = {"doc_type": "bill" if typ == "ACCPAY" else "invoice",
             ("supplier" if typ == "ACCPAY" else "customer"): contact.get("Name", ""),
             "number": inv.get("InvoiceNumber", ""), "date": xero_datetime(inv["Date"]).date().isoformat(),
             "due": xero_datetime(due).date().isoformat() if due else None, "pence": _pence(inv["Total"]),
             "due_pence": _pence(inv.get("AmountDue", 0)), "status": inv.get("Status", ""),
             "payee_bank": payee_bank(by_id.get(contact.get("ContactID"))) if typ == "ACCPAY" else None,
             "key": f"{rid}@{updated}", "source": {"system": "xero", "id": rid, "url": DOC_URL[typ] + rid, "updated": updated}}
        out.append((f, rid, f"{f['doc_type']} {f['number']} {contact.get('Name', '')} {f['pence'] / 100:.2f} due {f['due']}"))
    return out


def parse_xero_bank(path) -> list:
    """EvidenceStore parser for a synced snapshot file holding {"BankTransactions": [...], "BaseCurrency"?}."""
    snap = json.loads(Path(path).read_text("utf-8"))
    return bank_rows(snap.get("BankTransactions", []), snap.get("BaseCurrency", "GBP"))


def parse_xero_documents(path) -> list:
    """EvidenceStore parser for a synced snapshot file holding {"Invoices": [...], "Contacts": [...]}."""
    snap = json.loads(Path(path).read_text("utf-8"))
    return document_rows(snap.get("Invoices", []), snap.get("Contacts", []), snap.get("BaseCurrency", "GBP"))


def for_checks(rows: list, opening_pence: int | None = None) -> list:
    """Synced rows (engine.evidence.Row) in the shapes `engine run` checks take from bank CSVs and bill PDFs (#405):
    bank lines in date order with in, out and, given the balance before the first one, a running balance; ACCPAY
    bills with the id, payable amount and payee bank details that bank_change and the payment run compare against."""
    out, bal = [], opening_pence
    for r in sorted((r for r in rows if r.kind == "transaction"), key=lambda r: r.fields["date"]):
        f = r.fields
        bal = None if bal is None else bal + f["pence"]
        out.append(replace(r, fields={**f, "description": f["payee"] or f["type"], "in": max(f["pence"], 0),
                                      "out": max(-f["pence"], 0), **({} if bal is None else {"balance": bal})}))
    for r in (r for r in rows if r.kind != "transaction"):
        f, b = r.fields, r.fields.get("payee_bank") or {}  # raw details are compared when they hold an IBAN (#429)
        if f.get("doc_type") == "bill":
            r = replace(r, fields={**f, "id": f["number"] or f["source"]["id"], "payable_pence": f["pence"],
                                   "due": f["due"] or f["date"], "sort_code": b.get("sort_code"),
                                   "account": b.get("account"), "iban": normal_iban(b.get("raw")),
                                   "domain": None, "phone": None})
        out.append(r)
    return out
