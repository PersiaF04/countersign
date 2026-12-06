"""CIS deducted at a rate that does not match the subcontractor's HMRC verification (GOV.UK: CIS deductions, #213).

A contractor must verify each subcontractor with HMRC and deduct from the labour part of every payment at
the rate HMRC gives: 0% for gross payment status, 20% registered, 30% unmatched. Materials are not liable.
Payments: {"invoice", "gross", "labour", "net", "sources"} in pence, net being what reached the
subcontractor; deducted = gross - net. One red alert per contractor whose deductions differ.
"""
RATES = {"gross": 0, "registered": 20, "unmatched": 30}
RULE = {"name": "GOV.UK: CIS deductions and paying subcontractors",
        "url": "https://www.gov.uk/what-you-must-do-as-a-cis-contractor/make-deductions-and-pay-subcontractors"}


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def cis_verification(payments: list[dict], *, status: str, name: str, contractor: str,
                     verification_sources: list[dict]) -> list[dict]:
    """The alert when any payment's deduction is off the verified rate by more than a penny; pence = taken - due."""
    rate = RATES[status]
    wrong = []
    for p in payments:
        due, taken = round(p["labour"] * rate / 100), p["gross"] - p["net"]
        if abs(taken - due) > 1:
            wrong.append({**p, "due": due, "taken": taken, "rate_taken": round(100 * taken / p["labour"], 1)})
    if not wrong:
        return []
    diff = sum(w["taken"] - w["due"] for w in wrong)
    rates = sorted({w["rate_taken"] for w in wrong})
    seen = "/".join(f"{r:g}%" for r in rates)
    more = diff > 0
    return [{
        "id": f"cis.wrong_rate:{contractor}", "kind": "cis.wrong_verification", "severity": "red",
        "title": f"{contractor} is deducting CIS at {seen} from {name}, verified at {rate}%",
        "detail": f"On {', '.join(w['invoice'] for w in wrong)} {contractor} took {_gbp(sum(w['taken'] for w in wrong))} "
                  f"where {rate}% of labour is {_gbp(sum(w['due'] for w in wrong))}: {_gbp(abs(diff))} too "
                  f"{'much' if more else 'little'}. {name}'s HMRC status is {status} ({rate}%).",
        "action": (f"Ask {contractor} to refund {_gbp(diff)} and re-verify {name} with HMRC" if more else
                   f"Tell {contractor} it is under-deducting by {_gbp(-diff)}; it owes HMRC the difference"),
        "pence": diff, "deadline": None, "rule": RULE, "sources": verification_sources,
        "payments": [{k: w[k] for k in ("invoice", "labour", "taken", "due", "rate_taken")} | {"sources": w["sources"]}
                     for w in wrong],
    }]
