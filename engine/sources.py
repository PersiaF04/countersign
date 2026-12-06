"""Readers for e-invoices, emails and WhatsApp, each keeping its source."""
import email
import re
import xml.etree.ElementTree as ET
from email import policy
from pathlib import Path

from engine.paths import PACK

NS = {"cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
      "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"}


def money_pence(text: str) -> int:
    whole, _, frac = text.strip().partition(".")
    return int(whole) * 100 + int((frac + "00")[:2])


def read_ubl(rel: str) -> dict:
    root = ET.parse(PACK / rel).getroot()
    lines = []
    for ln in root.findall("cac:InvoiceLine", NS):
        lines.append({
            "name": ln.find("cac:Item/cbc:Name", NS).text,
            "kg": float(ln.find("cbc:InvoicedQuantity", NS).text),
            "unit_pence": money_pence(ln.find("cac:Price/cbc:PriceAmount", NS).text),
            "net_pence": money_pence(ln.find("cbc:LineExtensionAmount", NS).text),
        })
    acct = root.find("cac:PaymentMeans/cac:PayeeFinancialAccount", NS)
    return {
        "id": root.find("cbc:ID", NS).text,
        "issue": root.find("cbc:IssueDate", NS).text,
        "due": root.find("cbc:DueDate", NS).text,
        "payable_pence": money_pence(root.find("cac:LegalMonetaryTotal/cbc:PayableAmount", NS).text),
        "account": acct.find("cbc:ID", NS).text if acct is not None else None,
        "sort_code": acct.find("cac:FinancialInstitutionBranch/cbc:ID", NS).text if acct is not None else None,
        "lines": lines,
        "source": {"file": rel},
    }


def read_eml(rel: str) -> dict:
    with (PACK / rel).open("rb") as fh:
        msg = email.message_from_binary_file(fh, policy=policy.default)
    body = msg.get_body(preferencelist=("plain",))
    text = body.get_content() if body else ""
    sender = msg["From"] or ""
    m = re.search(r"@([\w.-]+)>?", sender)
    return {"from": sender, "domain": m.group(1).lower() if m else "", "subject": msg["Subject"] or "",
            "date": msg["Date"] or "", "message_id": msg["Message-ID"] or "", "text": text,
            "source": {"file": rel, "message_id": msg["Message-ID"] or ""}}
