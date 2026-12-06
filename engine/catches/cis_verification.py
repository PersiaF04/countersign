"""CIS deducted at a rate that does not match the subcontractor's HMRC verification (GOV.UK: CIS deductions, #213).

A contractor must verify each subcontractor with HMRC and deduct from the labour part of every payment at
the rate HMRC gives: 0% for gross payment status, 20% registered, 30% unmatched. Materials are not liable.
Payments: {"invoice", "gross", "labour", "net", "sources"} in pence, net being what reached the
subcontractor; deducted = gross - net. One red alert per contractor whose deductions differ.

HMRC can re-verify a subcontractor mid-year (unmatched to registered, say). Given dated `verifications`
[{"date", "status"}], a dated payment is judged at the status in force on its date (#372); undated
payments, and payments before the first verification, are judged at `status`.
"""
RATES = {"gross": 0, "registered": 20, "unmatched": 30}
RULE = {"name": "GOV.UK: CIS deductions and paying subcontractors",
        "url": "https://www.gov.uk/what-you-must-do-as-a-cis-contractor/make-deductions-and-pay-subcontractors"}


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _status_on(p: dict, verifications: list[dict], status: str) -> str:
    """The latest verification on or before the payment's date, else `status`."""
    if not p.get("date"):
        return status
    return next((v["status"] for v in sorted(verifications, key=lambda v: v["date"], reverse=True)
                 if v["date"] <= p["date"]), status)


def cis_verification(payments: list[dict], *, status: str, name: str, contractor: str,
                     verification_sources: list[dict], verifications: list[dict] | None = None) -> list[dict]:
    """The alert when any payment's deduction is off the verified rate by more than a penny.
    pence = over-deducted + under-deducted: each is its own correction, so they never cancel."""
    wrong, verifications = [], verifications or []
    for p in payments:
        rate = RATES[st := _status_on(p, verifications, status)]
        due, taken = round(p["labour"] * rate / 100), p["gross"] - p["net"]
        if abs(taken - due) > 1:
            pct = round(100 * taken / p["labour"], 1) if p["labour"] else None  # None: deducted from materials only
            wrong.append({**p, "due": due, "taken": taken, "rate_taken": pct, "rate_due": rate, "status": st})
    if not wrong:
        return []
    over = sum(w["taken"] - w["due"] for w in wrong if w["taken"] > w["due"])
    under = sum(w["due"] - w["taken"] for w in wrong if w["taken"] < w["due"])
    rate = "/".join(f"{r}%" for r in sorted({w["rate_due"] for w in wrong}))
    seen = "/".join(sorted({f"{w['rate_taken']:g}%" if w["rate_taken"] is not None else "on materials" for w in wrong}))
    fixes = ([f"ask {contractor} to refund {_gbp(over)} over-deducted and re-verify {name} with HMRC"] if over else []) + \
            ([f"tell {contractor} it under-deducted {_gbp(under)}, which it owes HMRC"] if under else [])
    return [{
        # the direction is in the id, so the watch re-raises a refund that turns into a liability of the same size
        "id": f"cis.wrong_rate:{contractor}:{'over' if over else ''}{'+' if over and under else ''}{'under' if under else ''}",
        "kind": "cis.wrong_verification", "severity": "red",
        "title": f"{contractor} is deducting CIS at {seen} from {name}, verified at {rate}",
        "detail": f"On {', '.join(w['invoice'] for w in wrong)} {contractor} took {_gbp(sum(w['taken'] for w in wrong))} "
                  f"where {rate} of labour is {_gbp(sum(w['due'] for w in wrong))}. " + (
                      f"{name}'s HMRC status when paid was {'/'.join(sorted({w['status'] for w in wrong}))}." if verifications
                      else f"{name}'s HMRC status is {status} ({RATES[status]}%)."),
        "action": (a := "; ".join(fixes))[0].upper() + a[1:],
        "pence": over + under, "deadline": None, "rule": RULE, "sources": verification_sources,
        "payments": [{k: w[k] for k in ("invoice", "labour", "taken", "due", "rate_taken")} | {"sources": w["sources"]}
                     for w in wrong],
    }]
