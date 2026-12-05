"""Thameside Format A bank CSV reader (Larkhall). Each line keeps its source row."""
import csv
from pathlib import Path

PACK = Path(__file__).resolve().parent.parent / "data" / "pack"


def pence(text: str) -> int:
    text = (text or "").strip().replace(",", "")
    if not text:
        return 0
    pounds, _, frac = text.partition(".")
    return int(pounds) * 100 + int((frac + "00")[:2]) * (1 if not pounds.startswith("-") else -1)


def read_bank(rel: str) -> list[dict]:
    """Read one Format A CSV (Windows-1252). Row numbers count the header as row 1."""
    path = PACK / rel
    rows = []
    with path.open(newline="", encoding="cp1252") as fh:
        for i, rec in enumerate(csv.DictReader(fh), start=2):
            d, m, y = rec["Transaction Date"].split("/")
            rows.append({
                "date": f"{y}-{m}-{d}",
                "type": rec["Transaction Type"],
                "description": rec["Transaction Description"],
                "out": pence(rec["Debit Amount"]),
                "in": pence(rec["Credit Amount"]),
                "balance": pence(rec["Balance"]),
                "source": {"file": rel, "row": i},
            })
    return rows
