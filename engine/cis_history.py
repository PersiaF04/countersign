"""A subcontractor's dated HMRC CIS verification history, as a `verification` evidence file (#437).

CSV with a header: date (YYYY-MM-DD), status (gross, net20 or net30, as HMRC's verification gives it) and
verification_number. Each record is a row whose locator is its CSV line, so an alert can cite the record
that set the rate a payment was judged at.
"""
import csv
from pathlib import Path

STATUS = {"gross": "gross", "net20": "registered", "net30": "unmatched",
          "registered": "registered", "unmatched": "unmatched"}  # HMRC's words -> cis_verification.RATES keys


def parse_cis_verifications(path) -> list:
    out = []
    with Path(path).open(encoding="utf-8", newline="") as f:
        for line, rec in enumerate(csv.DictReader(f), 2):
            status = STATUS.get(rec["status"].strip().lower())
            if status is None:
                raise ValueError(f"{path}:{line}: status {rec['status']!r}, expected gross, net20 or net30")
            fields = {"date": rec["date"].strip(), "status": status, "number": rec["verification_number"].strip()}
            out.append((fields, line, f"{fields['date']} {rec['status'].strip()} {fields['number']}"))
    return out
