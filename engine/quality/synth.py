"""Synthetic clean books from a seed (#343), and one-fault copies of them. Standard library only.

A client carries the inputs every catch takes, built clean: UK turnover under the VAT threshold, deposits
protected within 30 days, CIS at the verified rate, suppliers on stable bank details writing ordinary
emails, a receipt for every payment out, and an assistant that agrees with the client.
"""
import copy
import random
from datetime import date, timedelta

CATCHES = ("vat_threshold", "deposit_protection", "cis_verification", "bank_change", "missing_receipts",
           "assistant_contradiction")
RATES = {"gross": 0, "registered": 20, "unmatched": 30}
FIRST = ("Ada", "Ben", "Cara", "Dev", "Esme", "Femi", "Gus", "Hana", "Ivo", "Jun")
LAST = ("Okafor", "Patel", "Reid", "Shaw", "Tran", "Walsh", "Young")
SUPPLIERS = ("Brightwell Timber", "Calder Fixings", "Northgate Paper", "Riverside Tools", "Ashby Print")
JOBS = ("kitchen refit", "garden wall", "logo design", "loft boarding", "shop sign")
MONTHS = [f"{2025 + (m > 12)}-{(m - 1) % 12 + 1:02d}" for m in range(4, 16)]  # April 2025 to March 2026


def _src(file: str, row: int) -> dict:
    return {"file": file, "row": row}


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _date(rng: random.Random, month: str) -> date:
    return date.fromisoformat(f"{month}-{rng.randint(1, 28):02d}")


def _emails(rng: random.Random, key: str, p: dict) -> list[dict]:
    inv, bill = next(iter(p["invoices"].items()))
    sc, ac = p["accounts"][0].split()
    texts = [f"Please find attached invoice {inv} for {_gbp(bill['pence'])}, due {bill['due']}. Thanks.",
             f"Just to confirm our bank details have not changed; please pay {inv} to the usual account.",
             "Our yard is closed on the bank holiday Monday. Deliveries resume on Tuesday.",
             f"Remittance for {inv}: Sort Code: {sc} Account Number: {ac}, as usual."]
    return [{"from": f"{p['name'].title()} <accounts@{p['domains'][0]}>", "date": f"2026-03-{n + 2:02d}", "text": t,
             "source": _src(f"emails/{key}.eml", n)} for n, t in enumerate(rng.sample(texts, k=len(texts)))]


def client(seed: int, i: int) -> dict:
    """Client i of the books generated from `seed`: the same arguments always give the same books."""
    rng = random.Random(f"{seed}:{i}")
    name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
    invoices = [{"date": _date(rng, m).isoformat(), "pence": rng.randint(200_000, 600_000), "taxable_uk": True,
                 "source": _src("invoices.csv", n)} for n, m in enumerate(MONTHS)]  # at most £72,000 a year
    deposits, protections = [], []
    for n in range(rng.randint(1, 3)):
        got, pence, prop = _date(rng, rng.choice(MONTHS[:9])), rng.randint(60, 250) * 1000, f"Flat {n + 1}"
        deposits.append({"date": got.isoformat(), "pence": pence, "property": prop, "sources": [_src("bank.csv", n)]})
        protections.append({"date": (got + timedelta(days=rng.randint(0, 30))).isoformat(), "pence": pence,
                            "property": prop, "sources": [_src("dps.csv", n)]})
    status = rng.choice(sorted(RATES))
    payments = []
    for n in range(rng.randint(3, 6)):
        labour, materials = rng.randint(50_000, 400_000), rng.randint(0, 200_000)
        payments.append({"invoice": f"CIS-{n + 1}", "gross": labour + materials, "labour": labour,
                         "net": labour + materials - round(labour * RATES[status] / 100), "sources": [_src("cis.csv", n)]})
    payees = {}
    for n, s in enumerate(rng.sample(SUPPLIERS, k=2)):
        key = s.split()[0].lower()
        payees[key] = {"name": s.casefold(), "domains": [f"{key}.co.uk"], "phone": f"0161 496 0{n}{rng.randint(10, 99)}",
                       "accounts": [f"{rng.randint(10, 99)}-{rng.randint(10, 99)}-{rng.randint(10, 99)} "
                                    f"{rng.randint(10_000_000, 99_999_999)}"],
                       "invoices": {f"{key[:3].upper()}-{rng.randint(1000, 9999)}": {
                           "pence": rng.randint(10_000, 300_000), "due": "2026-04-15", "sources": [_src("bills.csv", n)]}}}
    bank, receipts = [], []
    for n, pence in enumerate(rng.sample(range(500, 40_000), k=rng.randint(4, 10))):  # distinct amounts
        s, paid = rng.choice(SUPPLIERS), _date(rng, rng.choice(MONTHS))
        bank.append({"date": paid.isoformat(), "pence": pence, "payee": f"CARD {s.upper()}", "source": _src("bank.csv", 10 + n)})
        receipts.append({"date": (paid + timedelta(days=rng.randint(-3, 3))).isoformat(), "pence": pence,
                         "supplier": f"{s} Ltd", "source": _src(f"receipts/{n}.jpg", 0)})
    messages = []
    for n, inv in enumerate(rng.sample(invoices, k=3)):
        d, amt, job = date.fromisoformat(inv["date"]), _gbp(inv["pence"]), rng.choice(JOBS)
        on, sent = f"{d.day} {d:%B}", (d + timedelta(days=2)).isoformat()
        messages += [{"from": "client", "date": sent, "text": f"{amt} came in on {on}, the fee for the {job}.",
                      "source": _src("chat.json", 2 * n)},
                     {"from": "assistant", "date": sent, "text": f"Noted: the {amt} of {on} is client income for the {job} invoice.",
                      "source": _src("chat.json", 2 * n + 1)}]
    return {"name": name, "as_of": "2026-03-31", "invoices": invoices, "deposits": deposits, "protections": protections,
            "cis": {"payments": payments, "status": status, "contractor": "Hallam Build", "sources": [_src("cis-verify.pdf", 1)]},
            "payees": payees, "emails": [e for k, p in payees.items() for e in _emails(rng, k, p)],
            "bank": bank, "receipts": receipts, "messages": messages}


def inject(c: dict, catch: str, rng: random.Random) -> dict:
    """A copy of client `c` with exactly one fault that `catch` exists to find."""
    c = copy.deepcopy(c)
    if catch == "vat_threshold":
        total = sum(r["pence"] for r in c["invoices"])
        c["invoices"].append({"date": "2026-03-20", "pence": 9_000_000 - total + rng.randint(1, 500_000),
                              "taxable_uk": True, "source": _src("invoices.csv", 99)})
    elif catch == "deposit_protection":
        i = rng.randrange(len(c["deposits"]))
        late = date.fromisoformat(c["deposits"][i]["date"]) + timedelta(days=rng.randint(31, 60))
        c["protections"][i]["date"] = late.isoformat()
    elif catch == "cis_verification":
        p = rng.choice(c["cis"]["payments"])
        wrong = rng.choice([r for r in RATES.values() if r != RATES[c["cis"]["status"]]])
        p["net"] = p["gross"] - round(p["labour"] * wrong / 100)
    elif catch == "bank_change":
        key, p = rng.choice(sorted(c["payees"].items()))
        c["emails"].append({"from": f"{p['name'].title()} <accounts@{key}-payments.com>", "date": "2026-03-20",
                            "text": "Please note our bank details have changed. Sort Code: 40-11-22 Account Number: "
                                    f"87654321. Please pay {next(iter(p['invoices']))} there.",
                            "source": _src("emails/new.eml", 0)})
    elif catch == "missing_receipts":
        c["receipts"].pop(rng.randrange(len(c["receipts"])))
    elif catch == "assistant_contradiction":
        m = rng.choice([m for m in c["messages"] if m["from"] == "assistant"])
        m["text"] = m["text"].split(" is client income")[0] + " is a transfer from your own savings."
    else:
        raise ValueError(f"unknown catch {catch}")
    return c
