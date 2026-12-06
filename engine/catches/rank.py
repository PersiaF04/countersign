"""One order for catches, so the desk and the digest list them the same way (#214).

A catch is an alert in the engine/CONTRACT.md shape: `id`, `severity` (red|amber), money as
`pence` or an `amount` Figure, and `deadline` as an ISO date or None. The order is:

1. Severity: every red above every amber, however close an amber's deadline is.
2. Days to deadline, sooner first. A deadline already passed gives negative days, so an
   overdue catch is the most urgent of its severity. No deadline sorts last.
3. Money at risk, larger first (absolute pence; a catch with no money counts as 0).
4. Ties keep a stable order by `id`.

Pure: no file IO, no clock. Callers pass `today`.
"""
from datetime import date

_SEVERITY = {"red": 0, "amber": 1}
_NO_DEADLINE = float("inf")


def _pence(catch: dict) -> int:
    if catch.get("pence") is not None:
        return abs(catch["pence"])
    amount = catch.get("amount") or {}
    return abs(amount.get("pence") or 0)


def score(catch: dict, today: date) -> tuple:
    """Sort key for one catch: lower sorts first."""
    deadline = catch.get("deadline")
    days = (date.fromisoformat(deadline) - today).days if deadline else _NO_DEADLINE
    return (_SEVERITY.get(catch.get("severity"), len(_SEVERITY)), days, -_pence(catch), catch.get("id", ""))


def rank(catches: list[dict], today: date) -> list[dict]:
    """The catches in desk order (a new list; the input is not changed)."""
    return sorted(catches, key=lambda c: score(c, today))
