"""A subcontractor's dated HMRC CIS verification history, as a `verification` evidence file (#437).

CSV with a header: date (YYYY-MM-DD), status (gross, net20 or net30, as HMRC's verification gives it) and
verification_number. Each record is a row whose locator is its CSV line, so an alert can cite the record
that set the rate a payment was judged at.
"""
import csv
import re
from datetime import date
from pathlib import Path

STATUS = {"gross": "gross", "net20": "registered", "net30": "unmatched",
          "registered": "registered", "unmatched": "unmatched"}  # HMRC's words -> cis_verification.RATES keys


def parse_cis_verifications(path) -> list:
    out = []
    with Path(path).open(encoding="utf-8-sig", newline="") as f:  # -sig: a CSV saved from Excel starts with a BOM
        for line, rec in enumerate(csv.DictReader(f), 2):
            status = STATUS.get(rec["status"].strip().lower())
            if status is None:
                raise ValueError(f"{path}:{line}: status {rec['status']!r}, expected gross, net20 or net30")
            day = rec["date"].strip()
            if not re.fullmatch(r"\d{4}-\d\d-\d\d", day):  # compared as strings with payment dates, so must be ISO
                raise ValueError(f"{path}:{line}: date {day!r}, expected YYYY-MM-DD")
            fields = {"date": date.fromisoformat(day).isoformat(), "status": status, "number": rec["verification_number"].strip()}
            out.append((fields, line, f"{fields['date']} {rec['status'].strip()} {fields['number']}"))
    return out
