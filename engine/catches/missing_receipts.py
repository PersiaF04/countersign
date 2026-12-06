"""Missing receipts: outgoing bank lines that no receipt or invoice accounts for (#225).

Bank lines are {"date", "pence", "payee", "source"} with outgoing payments as positive pence.
Documents are receipts or invoices {"date", "pence", "supplier", "source"}; "date" may be None
for an undated photo, which then matches on amount and supplier alone. A line is matched by a
document with the exact pence, a date within 3 days and a similar supplier name. Each document
matches at most one line: as many lines as possible are matched, then by the smallest total date gap
(a minimum-cost bipartite matching, #369), so a greedy closest-first pick never strands a line.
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
    """(line index, document index) pairs, each side used once: the most pairs, then the least total gap.

    Successive shortest augmenting paths (Bellman-Ford over the residual graph); inputs are a client's
    lines, so the O(V * E) per augmentation is small. Readings of one stored file (same `source.file_id`, e.g. intake's
    and a manifest's, #471) share one capacity: the file covers one line, through its closest qualifying reading."""
    key = [(doc.get("source") or {}).get("file_id") or ("#", j) for j, doc in enumerate(documents)]
    files = list(dict.fromkeys(key))
    gap, pick = {}, {}  # (line, file) -> least gap, and the reading that gives it
    for i, ln in enumerate(bank_lines):
        for j, doc in enumerate(documents):
            if doc["pence"] == ln["pence"] and similar(ln["payee"], doc["supplier"]):
                g, f = _days(ln["date"], doc["date"]), files.index(key[j])
                if (doc["date"] is None or g <= WINDOW) and g < gap.get((i, f), WINDOW + 2):
                    gap[i, f], pick[i, f] = g, j
    return sorted((i, pick[i, f]) for i, f in _assign(gap, len(bank_lines), len(files)))


def _assign(gap: dict, n_lines: int, n_docs: int) -> list[tuple[int, int]]:
    """The most (line, document) pairs from `gap`, each side once, then the least total gap."""
    doc_of, line_of = {}, {}  # line -> document, document -> line
    while True:
        dist = {("L", i): 0 for i in range(n_lines) if i not in doc_of}
        prev = {}
        for _ in range(n_lines + n_docs + 1):
            changed = False
            for (i, j), g in gap.items():  # unmatched edge: line -> document
                if doc_of.get(i) != j and ("L", i) in dist and dist["L", i] + g < dist.get(("D", j), float("inf")):
                    dist["D", j], prev["D", j], changed = dist["L", i] + g, i, True
            for j, i in line_of.items():  # matched edge, walked back: document -> its line
                if ("D", j) in dist and dist["D", j] - gap[i, j] < dist.get(("L", i), float("inf")):
                    dist["L", i], prev["L", i], changed = dist["D", j] - gap[i, j], j, True
            if not changed:
                break
        free = [j for j in range(n_docs) if j not in line_of and ("D", j) in dist]
        if not free:
            return sorted(doc_of.items())
        j = min(free, key=lambda j: (dist["D", j], j))
        while True:  # flip the path: each line on it takes the document before it
            i = prev["D", j]
            old = doc_of.get(i)
            doc_of[i], line_of[j] = j, i
            if old is None:
                break
            j = old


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
            "sources": [s for ln in missing for s in ln.get("sources", [ln["source"]])]}
