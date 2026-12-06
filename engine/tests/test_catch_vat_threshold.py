from engine.catches.vat_threshold import rolling, vat_threshold
from engine.clients.jordan_lee import SHEET, invoices


def rows_from_jordan():
    return [{"date": r["date"], "pence": r["pence"], "taxable_uk": r["cur"] == "GBP",
             "source": {"file": SHEET, "cell": f"Invoices!F{r['row']}", "excerpt": r["ref"]}} for r in invoices()]


def test_jordan_crossed_at_end_of_october_known_answer():
    # Same figures as the hand-written Jordan module: £87,800 to Sep, £91,300 to Oct 2026 (Monthly Totals sheet).
    rows = rows_from_jordan()
    assert rolling(rows, "2026-09")[0] == 8_780_000 and rolling(rows, "2026-10")[0] == 9_130_000
    c = vat_threshold(rows, registered=False, as_of="2026-11", name="Jordan")
    assert c["id"] == "vat.threshold" and c["severity"] == "red" and c["pence"] == 9_130_000
    assert c["deadline"] == "2026-11-30" and "from 2026-12-01" in c["detail"]
    assert all(s["file"] == SHEET for s in c["sources"]) and len(c["sources"]) == len(rolling(rows, "2026-10")[1])


def inv(month, pence, uk=True):
    return {"date": f"{month}-15", "pence": pence, "taxable_uk": uk, "source": {"file": "t.csv", "row": month}}


def test_registered_or_no_rows_is_never_a_catch():
    rows = [inv(f"2026-{m:02d}", 1_000_000) for m in range(1, 13)]
    assert vat_threshold(rows, registered=True, as_of="2026-12", name="A") is None
    assert vat_threshold([], registered=False, as_of="2026-12", name="A") is None


def test_exactly_the_threshold_is_not_over_it():
    rows = [inv(f"2026-{m:02d}", 750_000) for m in range(1, 13)]  # 12 x £7,500 = £90,000
    c = vat_threshold(rows, registered=False, as_of="2026-12", name="A")
    assert c["id"] == "vat.approaching" and c["severity"] == "amber"


def test_overseas_work_does_not_count_and_old_months_roll_off():
    rows = [inv("2025-01", 5_000_000)] + [inv(f"2026-{m:02d}", 400_000) for m in range(1, 13)]
    rows += [inv("2026-06", 9_000_000, uk=False)]
    assert vat_threshold(rows, registered=False, as_of="2026-12", name="A") is None  # £48,000 UK in 2026


def test_year_boundary_deadlines():
    rows = [inv("2026-12", 9_100_000)]
    c = vat_threshold(rows, registered=False, as_of="2026-12", name="A")
    assert c["deadline"] == "2027-01-31" and "from 2027-02-01" in c["detail"]
