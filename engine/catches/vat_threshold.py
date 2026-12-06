"""UK VAT registration threshold on a rolling 12 months (GOV.UK: Register for VAT, when to register).

If taxable turnover in the last 12 months goes over the threshold at the end of a month, the
business must tell HMRC within 30 days of that month end and is registered from the first day
of the second month after it. Rows are invoices: {"date": "YYYY-MM-DD", "pence": int,
"taxable_uk": bool, "source": {...}}; work for overseas business customers is not UK-taxable.
"""
from calendar import monthrange

THRESHOLD = 9_000_000  # £90,000 from 1 April 2024
APPROACHING = 0.85  # amber once the rolling total is within 15% of the threshold
RULE = {"name": "GOV.UK: Register for VAT", "url": "https://www.gov.uk/register-for-vat/when-to-register"}


def _shift(month: str, n: int) -> str:
    y, m = divmod(int(month[:4]) * 12 + int(month[5:7]) - 1 + n, 12)
    return f"{y}-{m + 1:02d}"


def rolling(rows: list[dict], end: str) -> tuple[int, list[dict]]:
    """UK-taxable turnover dated in the 12 months to the end of `end` (YYYY-MM), and its rows."""
    start = _shift(end, -11)
    hit = [r for r in rows if r["taxable_uk"] and start <= r["date"][:7] <= end]
    return sum(r["pence"] for r in hit), hit


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _month_end(month: str) -> str:
    return f"{month}-{monthrange(int(month[:4]), int(month[5:7]))[1]:02d}"


def vat_threshold(rows: list[dict], *, registered: bool, as_of: str, name: str,
                  threshold: int = THRESHOLD, registered_source: dict | None = None) -> dict | None:
    """The catch for the latest complete month up to `as_of` (YYYY-MM), or None."""
    if registered or not rows:
        return None
    first = min(r["date"][:7] for r in rows)
    month, crossed = first, None
    while month <= as_of:
        total, _ = rolling(rows, month)
        if total > threshold:
            crossed = month
            break
        month = _shift(month, 1)
    extra = [registered_source] if registered_source else []
    if crossed:
        total, hit = rolling(rows, crossed)
        notify, liable = _month_end(_shift(crossed, 1)), f"{_shift(crossed, 2)}-01"
        return {"id": "vat.threshold", "severity": "red",
                "title": f"{name}'s taxable turnover passed the {_gbp(threshold)} VAT threshold at the end of {_label(crossed)}",
                "detail": f"UK taxable turnover in the 12 months to {_month_end(crossed)} was {_gbp(total)} and they are not "
                          f"registered. HMRC must be told by {notify}; registration applies from {liable}.",
                "action": f"Tell {name} before their next invoice and register them for VAT from {liable}",
                "pence": total, "deadline": notify, "rule": RULE,
                "sources": [r["source"] for r in hit] + extra}
    total, hit = rolling(rows, as_of)
    if total >= threshold * APPROACHING:
        return {"id": "vat.approaching", "severity": "amber",
                "title": f"{name} is {_gbp(threshold - total)} below the VAT threshold",
                "detail": f"UK taxable turnover in the 12 months to {_month_end(as_of)} is {_gbp(total)}. One busy month "
                          f"could take it over {_gbp(threshold)}.",
                "action": f"Warn {name} and check expected invoices for the next month",
                "pence": total, "deadline": None, "rule": RULE,
                "sources": [r["source"] for r in hit] + extra}
    return None


def _label(month: str) -> str:
    return ["January", "February", "March", "April", "May", "June", "July", "August", "September",
            "October", "November", "December"][int(month[5:7]) - 1] + " " + month[:4]
