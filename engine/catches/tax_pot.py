"""Tax as you go: for each payment in, how much of it to put aside for income tax and Class 4 NI.

The set-aside for a payment is the tax due on profit to date after it, less the tax due before it,
so the set-asides add up exactly to the year's tax on the same income. Profit to date is income to
date less `expenses_pence` (the year's allowable expenses, taken from the first pound in), never
below zero. `rates["other_income"]` (e.g. salary) uses the personal allowance and basic band first.
Integer pence: income tax is rounded half up once over its bands, Class 4 NI once over its bands,
as engine.clients.carter.income_tax does. Above £100,000 of income the personal allowance falls by £1 for every
£2 (none left at £125,140) and taxable income over £125,140 is taxed at 45% (GOV.UK Income Tax rates,
England/Wales/NI, via reference/rates.md). `finance_costs_pence` (residential mortgage interest) earns the 20%
tax credit on the lowest of the costs, profit to date and income above the allowance, as carter.py does.
"""
from decimal import ROUND_HALF_UP, Decimal

from engine.build import gbp
from engine.clients.carter import ALLOWANCE, BASIC_BAND, line_of

RATES_SRC = "reference/rates.md"
RATES_2026_27 = {"allowance": ALLOWANCE, "basic_band": BASIC_BAND, "basic_pct": 20, "higher_pct": 40,
                 "taper_from": 10000000, "additional_from": 12514000, "additional_pct": 45, "finance_credit_pct": 20,
                 "class4_lower": 1257000, "class4_upper": 5027000, "class4_main_pct": 6, "class4_upper_pct": 2,
                 "other_income": 0,
                 "sources": [line_of(RATES_SRC, t) for t in ("Standard Personal Allowance", "Personal Allowance taper",
                                                             "Basic rate (20%)", "Additional rate (45%)",
                                                             "Residential finance cost tax credit",
                                                             "Class 4 main rate", "Class 4 additional rate")]}
GOV_UK = "GOV.UK Income Tax rates (gov.uk/income-tax-rates)"


def allowance(income: int, r: dict) -> int:
    """Personal allowance after the taper: £1 lost for every £2 of income over `taper_from`, never below zero."""
    return max(0, r["allowance"] - max(0, income - r["taper_from"]) // 2)


def _band(income: int, r: dict) -> str:
    if income <= r["allowance"]:
        return "personal allowance"
    if income <= r["allowance"] + r["basic_band"]:
        return "basic rate"
    if income <= r["taper_from"]:
        return "higher rate"
    return "60% effective band (allowance taper)" if income <= r["additional_from"] else "additional rate"


def due(profit: int, r: dict, finance_costs: int = 0) -> int:
    """Income tax on other income + profit, less that on other income alone, less the finance-cost credit,
    plus Class 4 NI on profit."""
    def income_tax(income, credit_on=0):  # credit comes off before the one rounding, so it can't overshoot by 1p
        taxable = max(0, income - allowance(income, r))
        basic = min(taxable, r["basic_band"])
        higher = max(0, min(taxable, r["additional_from"]) - basic)
        extra = max(0, taxable - r["additional_from"])
        return (basic * r["basic_pct"] + higher * r["higher_pct"] + extra * r["additional_pct"]
                - credit_on * r["finance_credit_pct"] + 50) // 100
    income = r["other_income"] + profit
    credit_on = max(0, min(finance_costs, profit, income - allowance(income, r)))
    main = max(0, min(profit, r["class4_upper"]) - r["class4_lower"])
    upper = max(0, profit - r["class4_upper"])
    class4 = (main * r["class4_main_pct"] + upper * r["class4_upper_pct"] + 50) // 100
    return income_tax(income, credit_on) - income_tax(r["other_income"]) + class4


def tax_pot(payments: list[dict], *, expenses_pence: int = 0, finance_costs_pence: int = 0, rates: dict,
            tax_year_start: str) -> list[dict]:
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
        d0, d1 = due(before, rates, finance_costs_pence), due(after, rates, finance_costs_pence)
        set_aside = d1 - d0
        pot += set_aside
        b0, b1 = _band(rates["other_income"] + before, rates), _band(rates["other_income"] + after, rates)
        where = f"crosses from the {b0} into the {b1}" if b0 != b1 else f"all in the {b1}"
        if rates["other_income"] + after > rates["taper_from"]:
            where += (f" (allowance falls £1 per £2 over {gbp(rates['taper_from'])}, "
                      f"{rates['additional_pct']}% over {gbp(rates['additional_from'])}: {GOV_UK})")
        credit = f" after the {rates['finance_credit_pct']}% finance-cost credit" if finance_costs_pence else ""
        rows.append({"date": p["date"], "pence": p["pence"], "payer": p.get("payer") or p.get("payee") or None,
                     "set_aside_pence": set_aside,
                     "rate": float((Decimal(set_aside) / p["pence"]).quantize(Decimal("0.001"), ROUND_HALF_UP)),
                     "pot_pence": pot,
                     "working": f"Profit to date {gbp(before)} to {gbp(after)}: {where}; tax due{credit} "
                                f"{gbp(d0)} to {gbp(d1)}, so put aside {gbp(set_aside)}",
                     "sources": [p["source"], *rates["sources"]]})
    return rows
