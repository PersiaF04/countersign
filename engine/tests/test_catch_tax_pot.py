from datetime import date, timedelta

from engine.bank import pence
from engine.catches.tax_pot import RATES_2026_27, due, tax_pot
from engine.clients.carter import NOV, SALARY, SHEET, build
from engine.vat import read_xlsx

START = "2026-04-06"


def pay(d, p):
    return {"date": d, "pence": p, "payer": "A", "source": {"file": "t.csv", "row": d}}


def test_set_asides_add_up_to_the_year_total_exactly():
    rows = tax_pot([pay(f"2026-{m:02d}-15", 333_333 + m * 77_777) for m in range(4, 13)],
                   expenses_pence=1_000_001, rates=RATES_2026_27, tax_year_start=START)
    income = sum(333_333 + m * 77_777 for m in range(4, 13))
    assert sum(r["set_aside_pence"] for r in rows) == rows[-1]["pot_pence"] == due(income - 1_000_001, RATES_2026_27)


def test_payment_crossing_the_personal_allowance_splits():
    first, second = tax_pot([pay("2026-06-01", 500_000), pay("2026-05-01", 1_000_000)],
                            rates=RATES_2026_27, tax_year_start=START)
    assert first["date"] == "2026-05-01" and first["set_aside_pence"] == 0
    # £15,000 profit: £2,430 over the allowance at 20% = 486.00 + Class 4 6% = 145.80.
    assert second["set_aside_pence"] == 63_180 and second["rate"] == 0.126 and second["pot_pence"] == 63_180
    assert "personal allowance into the basic rate" in second["working"]
    assert second["sources"][0] == {"file": "t.csv", "row": "2026-06-01"}
    assert all(s["file"] == "reference/rates.md" and s["line"] for s in second["sources"][1:])


def test_payment_crossing_into_higher_rate():
    first, second = tax_pot([pay("2026-05-01", 5_000_000), pay("2026-06-01", 1_000_000)],
                            rates=RATES_2026_27, tax_year_start=START)
    # £50,000: 37,430 x 20% = 7,486 + 37,430 x 6% = 2,245.80 -> 9,731.80.
    # £60,000: 7,540 + 9,730 x 40% = 3,892 -> 11,432; Class 4 2,262 + 9,730 x 2% = 194.60 -> 13,888.60.
    assert first["set_aside_pence"] == 973_180 and second["set_aside_pence"] == 415_680
    assert "basic rate into the higher rate" in second["working"] and second["pot_pence"] == 1_388_860


def test_known_answers_over_100k():
    """Sole trader, 2026-27 England/Wales/NI (GOV.UK via reference/rates.md). Class 4: 37,700 x 6% = 2,262 + 2% over 50,270.
    £100,000: allowance 12,570, taxable 87,430: 7,540 + 49,730 x 40% = 19,892 -> 27,432; NI 2,262 + 994.60 -> 30,688.60.
    £110,000: allowance 12,570 - 5,000 = 7,570, taxable 102,430: 7,540 + 64,730 x 40% = 25,892 -> 33,432;
              NI 2,262 + 1,194.60 -> 36,888.60.
    £125,140: allowance 0, taxable 125,140: 7,540 + 87,440 x 40% = 34,976 -> 42,516; NI 2,262 + 1,497.40 -> 46,275.40.
    £150,000: 7,540 + 34,976 + 24,860 x 45% = 11,187 -> 53,703; NI 2,262 + 1,994.60 -> 57,959.60."""
    for profit, total in ((10_000_000, 3_068_860), (11_000_000, 3_688_860), (12_514_000, 4_627_540),
                          (15_000_000, 5_795_960)):
        assert due(profit, RATES_2026_27) == total
        rows = tax_pot([pay(f"2026-{m:02d}-15", profit // 9) for m in range(4, 12)] +
                       [pay("2026-12-15", profit - 8 * (profit // 9))], rates=RATES_2026_27, tax_year_start=START)
        assert sum(r["set_aside_pence"] for r in rows) == rows[-1]["pot_pence"] == total


def test_payment_crossing_100k_shows_the_60_percent_band():
    _, second = tax_pot([pay("2026-05-01", 9_500_000), pay("2026-06-01", 1_000_000)],
                        rates=RATES_2026_27, tax_year_start=START)
    # £95,000 -> £105,000: 5,000 at 40% + 2% NI, 5,000 at 60% + 2% NI (allowance loses 2,500) = 2,100 + 3,100 = 5,200.
    assert second["set_aside_pence"] == 520_000
    assert "higher rate into the 60% effective band" in second["working"] and "GOV.UK" in second["working"]


def test_finance_credit_never_makes_a_set_aside_negative():
    """Odd pence: salary £30,000.03, first profit £1,000.03, all covered by mortgage interest. Basic-rate tax on the
    profit and the 20% credit are both 200.006; rounded apart they gave 200.00 - 200.01 = -0.01 (#283 review)."""
    rates = {**RATES_2026_27, "other_income": 3_000_003, "class4_main_pct": 0, "class4_upper_pct": 0}
    rows = tax_pot([pay("2026-05-01", 100_003), pay("2026-06-01", 1_234_567)], finance_costs_pence=500_001,
                   rates=rates, tax_year_start=START)
    assert rows[0]["set_aside_pence"] == 0 and all(r["set_aside_pence"] >= 0 for r in rows)
    assert rows[-1]["pot_pence"] == due(1_334_570, rates, 500_001)


def helen_payments():
    """Rent as carter.py reads it: Rent!C5:E11 (dated by column B), the November statement, then Dec-Mar projected."""
    rent, out = read_xlsx(SHEET)["Rent"], []
    for r in range(5, 12):
        d = (date(1899, 12, 30) + timedelta(days=int(rent[f"B{r}"]))).isoformat()
        out += [{"date": d, "pence": pence(rent[f"{c}{r}"]), "payer": "Hollybush",
                 "source": {"file": SHEET, "cell": f"Rent!{c}{r}"}} for c in "CDE"]
    out += [{"date": d, "pence": p, "payer": "Hollybush", "source": {"file": NOV, "page": 1}}
            for d, p in (("2026-11-01", 205000), ("2026-11-03", 215000), ("2026-11-01", 210000))]
    return out + [{"date": f"{y}-{m:02d}-01", "pence": p, "payer": "Hollybush (projected)", "source": {"file": SHEET, "cell": "Rent!C5:E11"}}
                  for y, m in ((2026, 12), (2027, 1), (2027, 2), (2027, 3)) for p in (205000, 215000, 210000)]


def test_helen_pot_equals_carter_tax_on_the_same_income():
    """carter.py projects the full year (Dec-Mar rent and costs at a run rate), so this feeds the same projected
    rent and year costs, with her salary as other income and no Class 4 (property income). Without finance costs the
    pot is carter's tax on the property; with her mortgage interest it is carter's final figure after the 20% credit."""
    t = build()["tax"]
    rates = {**RATES_2026_27, "other_income": SALARY, "class4_main_pct": 0, "class4_upper_pct": 0}
    rows = tax_pot(helen_payments(), expenses_pence=t["costs"], rates=rates, tax_year_start=START)
    assert sum(r["pence"] for r in rows) == t["rent"] == 7_560_000
    assert rows[-1]["pot_pence"] == t["on_property"] == 1_825_564
    assert [r["date"] for r in rows] == sorted(r["date"] for r in rows)
    rows = tax_pot(helen_payments(), expenses_pence=t["costs"], finance_costs_pence=t["finance"], rates=rates,
                   tax_year_start=START)
    assert rows[-1]["pot_pence"] == t["tax"] == 1_350_556
    assert all(r["set_aside_pence"] >= 0 for r in rows) and "finance-cost credit" in rows[-1]["working"]
