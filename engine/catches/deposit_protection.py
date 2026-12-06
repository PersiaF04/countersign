"""Tenancy deposit not protected within 30 days (GOV.UK: deposit protection schemes and landlords, #213).

A landlord who takes a deposit on an assured shorthold tenancy must put it in a government-backed
scheme within 30 days of receiving it and give the tenant the prescribed information. If not, a
court can order the landlord to pay the tenant 1 to 3 times the deposit. Deposits and protections:
{"date": "YYYY-MM-DD", "pence": int, "property"?: str, "sources": [...]}; a protection is a scheme
payment or certificate. Red once the 30 days have passed unprotected; amber while they are running.
"""
from datetime import date, timedelta

DAYS = 30
RULE = {"name": "GOV.UK: Deposit protection schemes and landlords", "url": "https://www.gov.uk/deposit-protection-schemes-and-landlords"}


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _protects(p: dict, d: dict, deadline: str) -> bool:
    same = p.get("property") == d.get("property") if p.get("property") and d.get("property") else p["pence"] == d["pence"]
    return same and d["date"] <= p["date"] <= deadline


def deposit_protection(deposits: list[dict], protections: list[dict], *, as_of: str, name: str,
                       landlord: bool = True) -> list[dict]:
    """One alert per deposit with no protection dated within 30 days of receipt, judged on `as_of`."""
    if not landlord:
        return []
    out = []
    for d in deposits:
        deadline = (date.fromisoformat(d["date"]) + timedelta(days=DAYS)).isoformat()
        if any(_protects(p, d, deadline) for p in protections):
            continue
        late = as_of > deadline
        what = f"{d['property']}'s {_gbp(d['pence'])} deposit" if d.get("property") else f"A {_gbp(d['pence'])} deposit"
        out.append({
            "id": f"deposit.unprotected:{d['date']}:{d['pence']}", "kind": "deposit.unprotected",
            "severity": "red" if late else "amber",
            "title": f"{what} {'is not' if late else 'is not yet'} in a protection scheme",
            "detail": f"{name} received it on {d['date']}. A landlord must protect a deposit within {DAYS} days of receiving it "
                      f"(by {deadline}) and give the tenant the prescribed information; a court can order the landlord to pay "
                      f"the tenant {_gbp(d['pence'])} to {_gbp(3 * d['pence'])} (1 to 3 times the deposit).",
            "action": "Protect the deposit in a government-backed scheme now and send the tenant the prescribed information",
            "pence": d["pence"], "deadline": deadline, "rule": RULE, "sources": d["sources"],
        })
    return out
