"""Tenancy deposit not protected within 30 days (GOV.UK: deposit protection schemes and landlords, #213).

A landlord who takes a deposit on an assured shorthold tenancy must put it in a government-backed
scheme within 30 days of receiving it and give the tenant the prescribed information. If not, a
court can order the landlord to pay the tenant 1 to 3 times the deposit. Deposits and protections:
{"date": "YYYY-MM-DD", "pence": int, "property"?: str, "sources": [...]}; a protection is a scheme
payment or certificate. Red once the 30 days have passed unprotected; amber while they are running.

The 30 days run from when the landlord gets the deposit, which can be days before the bank shows it
(paid on signing, a cheque or a BACS transfer in transit), so a protection up to LEAD days before the
bank date counts when it names the property (#371); the 30 days then run from that earlier date. A
deposit may be protected in parts: protections for the same property inside the window add up (#370).
Unnamed protections still need one payment of the exact amount, on or after the deposit date.
"""
from datetime import date, timedelta

DAYS, LEAD = 30, 3  # days to protect; days a protection may precede the bank date
RULE = {"name": "GOV.UK: Deposit protection schemes and landlords", "url": "https://www.gov.uk/deposit-protection-schemes-and-landlords"}


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _shift(day: str, n: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=n)).isoformat()


def _cover(d: dict, protections: list[dict], used: set, deadline: str) -> list[int]:
    """Unused protections that together cover the whole deposit inside its window, or [].

    Same property when both name one: one covering payment first, else parts added up earliest first.
    Otherwise one of the same amount on or after the deposit date: an unnamed payment before it may be
    another deposit's, so only a protection naming the property gets the LEAD days."""
    start = (date.fromisoformat(d["date"]) - timedelta(days=LEAD)).isoformat()
    free = sorted((p["date"], i) for i, p in enumerate(protections) if i not in used and p["date"] <= deadline)
    if d.get("property"):
        mine = [i for day, i in free if day >= start and protections[i].get("property") == d["property"]]
        whole = next(([i] for i in mine if protections[i]["pence"] >= d["pence"]), None)
        if whole:
            return whole
        parts, total = [], 0
        for i in mine:
            parts, total = parts + [i], total + protections[i]["pence"]
            if total >= d["pence"]:
                return parts
    return next(([i] for day, i in free if day >= d["date"] and protections[i]["pence"] == d["pence"]
                 and not (protections[i].get("property") and d.get("property"))), [])


def deposit_protection(deposits: list[dict], protections: list[dict], *, as_of: str, name: str,
                       landlord: bool = True) -> list[dict]:
    """One alert per deposit with no protection dated within 30 days of receipt, judged on `as_of`."""
    if not landlord:
        return []
    out, used, short = [], set(), []  # each protection covers one deposit; short: older deposits left uncovered
    for d in sorted(deposits, key=lambda d: d["date"]):
        # a protection naming the flat before the bank date shows the money was held by then: the 30 days run from it
        start = (date.fromisoformat(d["date"]) - timedelta(days=LEAD)).isoformat()
        # ... unless it also fits an older, still uncovered deposit for the flat, whose part it may be
        older = [o for o in short if o.get("property") == d.get("property") and o["date"] < d["date"]]
        early = sorted((p["date"], i) for i, p in enumerate(protections) if i not in used and d.get("property")
                       and p.get("property") == d["property"] and start <= p["date"] < d["date"]
                       and not any(_shift(o["date"], -LEAD) <= p["date"] <= _shift(o["date"], DAYS) for o in older))
        held = early[0][0] if early else d["date"]
        deadline = (date.fromisoformat(held) + timedelta(days=DAYS)).isoformat()
        hit = _cover(d, protections, used, deadline)
        if hit:
            used.update(hit)
            continue
        short.append(d)
        d = {**d, "sources": d["sources"] + (protections[early[0][1]]["sources"] if early else [])}
        late = as_of > deadline
        what = f"{d['property']}'s {_gbp(d['pence'])} deposit" if d.get("property") else f"A {_gbp(d['pence'])} deposit"
        out.append({
            "id": f"deposit.unprotected:{d['date']}:{d['pence']}", "kind": "deposit.unprotected",
            "severity": "red" if late else "amber",
            "title": f"{what} {'is not' if late else 'is not yet'} in a protection scheme",
            "detail": f"{name} received it on {held}. A landlord must protect a deposit within {DAYS} days of receiving it "
                      f"(by {deadline}) and give the tenant the prescribed information; a court can order the landlord to pay "
                      f"the tenant {_gbp(d['pence'])} to {_gbp(3 * d['pence'])} (1 to 3 times the deposit).",
            "action": "Protect the deposit in a government-backed scheme now and send the tenant the prescribed information",
            "pence": d["pence"], "deadline": deadline, "rule": RULE, "sources": d["sources"],
        })
    return out
