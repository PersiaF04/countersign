"""Missing receipts: outgoing bank lines that no receipt or invoice accounts for (#225).

Bank lines are {"date", "pence", "payee", "source"} with outgoing payments as positive pence.
Documents are receipts or invoices {"date", "pence", "supplier", "source"}; "date" may be None
for an undated photo, which then matches on amount and supplier alone. A line is matched by a
document with the exact pence, a date within 3 days and a similar supplier name. Each document
matches at most one line, closest date first.
"""
import re
from datetime import date

WINDOW = 3  # days either side of the bank date
NOISE = {"card", "ltd", "limited", "co", "the", "uk", "plc", "online"}


def _tokens(name: str) -> set[str]:
    words = re.sub(r"[^\w\s]", " ", name.casefold()).split()
    return {w for w in words if not w.isdigit() and w not in NOISE}


def similar(a: str, b: str) -> bool:
    """At least half of the shorter name's words appear in the other."""
    ta, tb = _tokens(a), _tokens(b)
    return bool(ta and tb) and len(ta & tb) * 2 >= min(len(ta), len(tb))


def _days(a: str, b: str | None) -> int:
    if b is None:
        return WINDOW + 1  # undated: allowed, but after every dated candidate
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)


def match_pairs(bank_lines: list[dict], documents: list[dict]) -> list[tuple[int, int]]:
    """(line index, document index) pairs: each side used once, closest date first."""
    pairs = []
    for i, ln in enumerate(bank_lines):
        for j, doc in enumerate(documents):
            if doc["pence"] != ln["pence"] or not similar(ln["payee"], doc["supplier"]):
                continue
            gap = _days(ln["date"], doc["date"])
            if doc["date"] is None or gap <= WINDOW:
                pairs.append((gap, i, j))
    done, used, out = set(), set(), []
    for _, i, j in sorted(pairs):
        if i not in done and j not in used:
            done.add(i), used.add(j)
            out.append((i, j))
    return out


def missing_receipts(bank_lines: list[dict], documents: list[dict], *, min_pence: int = 0,
                     exclude: tuple[str, ...] = ()) -> list[dict]:
    """Bank lines with no matching document, at or above min_pence and not excluded (regex on payee)."""
    done = {i for i, _ in match_pairs(bank_lines, documents)}
    skip = [re.compile(p, re.I) for p in exclude]
    return [dict(ln) for i, ln in enumerate(bank_lines)
            if i not in done and ln["pence"] >= min_pence and not any(p.search(ln["payee"]) for p in skip)]


def missing_alert(missing: list[dict], *, name: str) -> dict | None:
    """The summary alert for the missing lines, in the CONTRACT alert shape, or None."""
    if not missing:
        return None
    total = sum(ln["pence"] for ln in missing)
    return {"id": "receipts.missing", "severity": "amber",
            "title": f"{name} has {len(missing)} payments with no receipt (£{total / 100:,.2f})",
            "detail": "No receipt or invoice with the same amount, a date within 3 days and a matching supplier.",
            "action": f"Ask {name} for the receipts", "pence": total, "deadline": None, "rule": None,
            "sources": [ln["source"] for ln in missing]}
