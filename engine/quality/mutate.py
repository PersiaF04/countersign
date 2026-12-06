"""Mutation pass (#365): nudge one input of a catch and count how often its outcome flips.

Each run of the harness (clean and one-fault clients) is copied and one record the catch reads is
perturbed: an amount by 1p or 1%, a date by a day, or a word swapped for a synonym. A flip is a run
whose outcome (any alert or none) differs from the unmutated run. A flip is not always wrong: 1p
less in a deposit scheme is a real shortfall. docs/quality.md says which flips are real gaps.
"""
import copy
import random
import re
from datetime import date, timedelta

from engine.quality.harness import SEED, N, alerts, runs
from engine.quality.synth import CATCHES

INPUTS = {"vat_threshold": lambda c: c["invoices"], "deposit_protection": lambda c: c["deposits"] + c["protections"],
          "cis_verification": lambda c: c["cis"]["payments"], "bank_change": lambda c: c["emails"],
          "missing_receipts": lambda c: c["bank"] + c["receipts"], "assistant_contradiction": lambda c: c["messages"]}
SYNONYMS = [("have changed", "have been updated"), ("bank details", "banking details"), ("Sort Code", "sort code"),
            ("Account Number", "Account No."), ("Sort Code:", "Sort-code:"),
            ("Account Number:", "A/C No:"), ("bank details have changed", "we have moved banks"), ("Please", "Kindly"), ("as usual", "as before"), ("Ltd", "Limited"),
            ("CARD ", "CARD PAYMENT "), ("fee for", "payment for"), ("came in", "arrived"), ("income", "earnings"),
            ("savings", "own money"), ("your own savings", "your ISA"), ("Noted:", "Got it,")]
UNREAD = {"bank_change": {"amount ±1p", "amount ±1%", "date ±1 day"}}  # it reads email wording and accounts only
MONEY = re.compile(r"£([\d,]+\.\d\d)")


def _amount(r: dict, rng: random.Random, step) -> bool:
    key = next((k for k in ("pence", "net") if k in r), None)
    if key:
        r[key] += step(r[key]) * rng.choice((-1, 1))
        return True
    m = MONEY.search(r.get("text", ""))
    if m:
        p = round(float(m[1].replace(",", "")) * 100)
        p += step(p) * rng.choice((-1, 1))
        r["text"] = r["text"][:m.start()] + f"£{p / 100:,.2f}" + r["text"][m.end():]
    return bool(m)


def _date(r: dict, rng: random.Random) -> bool:
    if not r.get("date"):
        return False
    r["date"] = (date.fromisoformat(r["date"]) + timedelta(days=rng.choice((-1, 1)))).isoformat()
    return True


def _words(r: dict, rng: random.Random) -> bool:
    fits = [(k, a, b) for k in ("text", "supplier", "payee") for a, b in SYNONYMS if a in r.get(k, "")]
    if fits:
        k, a, b = rng.choice(fits)
        r[k] = r[k].replace(a, b, 1)
    return bool(fits)


KINDS = {"amount ±1p": lambda r, g: _amount(r, g, lambda p: 1),
         "amount ±1%": lambda r, g: _amount(r, g, lambda p: max(1, round(abs(p) / 100))),
         "date ±1 day": _date, "synonym": _words}


def mutate(c: dict, catch: str, kind: str, rng: random.Random) -> dict | None:
    """A copy of `c` with one input of `catch` perturbed, or None if no input of it takes this kind."""
    if kind in UNREAD.get(catch, ()):
        return None
    c = copy.deepcopy(c)
    for r in rng.sample(INPUTS[catch](c), k=len(INPUTS[catch](c))):
        if KINDS[kind](r, rng):
            return c
    return None


def flips(seed: int = SEED, n: int = N) -> dict[str, dict[str, list[int]]]:
    """{catch: {kind: [runs mutated, false alarms gained, catches lost]}}."""
    rng, out = random.Random(f"mutate:{seed}"), {k: {m: [0, 0, 0] for m in KINDS} for k in CATCHES}
    for c, _ in runs(seed, n):
        base = {k: bool(v) for k, v in alerts(c).items()}
        for k in CATCHES:
            for m, s in out[k].items():
                if (mc := mutate(c, k, m, rng)) is not None:
                    now = bool(alerts(mc)[k])
                    s[0] += 1
                    s[1] += now and not base[k]
                    s[2] += base[k] and not now
    return out
