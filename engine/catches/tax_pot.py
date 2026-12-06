"""Tax as you go: for each payment in, how much of it to put aside for income tax and Class 4 NI.

The set-aside for a payment is the tax due on profit to date after it, less the tax due before it,
so the set-asides add up exactly to the year's tax on the same income. Profit to date is income to
date less `expenses_pence` (the year's allowable expenses, taken from the first pound in), never
below zero. `rates["other_income"]` (e.g. salary) uses the personal allowance and basic band first.
Integer pence: income tax is rounded half up once over its bands, Class 4 NI once over its bands,
as engine.clients.carter.income_tax does. The taper above £100,000 and the 45% band are not modelled.
"""
from decimal import ROUND_HALF_UP, Decimal

from engine.build import gbp
from engine.clients.carter import ALLOWANCE, BASIC_BAND, line_of

RATES_SRC = "reference/rates.md"
RATES_2026_27 = {"allowance": ALLOWANCE, "basic_band": BASIC_BAND, "basic_pct": 20, "higher_pct": 40,
                 "class4_lower": 1257000, "class4_upper": 5027000, "class4_main_pct": 6, "class4_upper_pct": 2,
                 "other_income": 0,
                 "sources": [line_of(RATES_SRC, t) for t in ("Standard Personal Allowance", "Basic rate (20%)",
                                                             "Class 4 main rate", "Class 4 additional rate")]}
TAPER_FROM = 10000000


def _band(income: int, r: dict) -> str:
    if income <= r["allowance"]:
        return "personal allowance"
    return "basic rate" if income <= r["allowance"] + r["basic_band"] else "higher rate"


def due(profit: int, r: dict) -> int:
    """Income tax on other income + profit, less that on other income alone, plus Class 4 NI on profit."""
    def income_tax(income):
        taxable = max(0, income - r["allowance"])
        basic = min(taxable, r["basic_band"])
        return (basic * r["basic_pct"] + (taxable - basic) * r["higher_pct"] + 50) // 100
    main = max(0, min(profit, r["class4_upper"]) - r["class4_lower"])
    upper = max(0, profit - r["class4_upper"])
    class4 = (main * r["class4_main_pct"] + upper * r["class4_upper_pct"] + 50) // 100
    return income_tax(r["other_income"] + profit) - income_tax(r["other_income"]) + class4


def tax_pot(payments: list[dict], *, expenses_pence: int = 0, rates: dict, tax_year_start: str) -> list[dict]:
    """One row per payment in date order: {date, pence, set_aside_pence, rate, pot_pence, working, sources}.
    `rate` is set-aside / payment as a fraction rounded half up to 0.1% (0.260 = 26.0%)."""
    y = int(tax_year_start[:4])
    end = f"{y + 1}{tax_year_start[4:]}"
    rows, income, pot = [], 0, 0
    for p in sorted(payments, key=lambda p: p["date"]):
        if not tax_year_start <= p["date"] < end:
            raise ValueError(f"{p['date']} is outside the tax year from {tax_year_start}")
        before = max(0, income - expenses_pence)
        income += p["pence"]
        after = max(0, income - expenses_pence)
        if rates["other_income"] + after > TAPER_FROM:
            raise ValueError("income over £100,000: allowance taper not modelled")
        set_aside = due(after, rates) - due(before, rates)
        pot += set_aside
        b0, b1 = _band(rates["other_income"] + before, rates), _band(rates["other_income"] + after, rates)
        where = f"crosses from the {b0} into the {b1}" if b0 != b1 else f"all in the {b1}"
        rows.append({"date": p["date"], "pence": p["pence"], "payer": p.get("payer"), "set_aside_pence": set_aside,
                     "rate": float((Decimal(set_aside) / p["pence"]).quantize(Decimal("0.001"), ROUND_HALF_UP)),
                     "pot_pence": pot,
                     "working": f"Profit to date {gbp(before)} to {gbp(after)}: {where}; tax due "
                                f"{gbp(due(before, rates))} to {gbp(due(after, rates))}, so put aside {gbp(set_aside)}",
                     "sources": [p["source"], *rates["sources"]]})
    return rows
