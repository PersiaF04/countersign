from engine.build import build
from engine.forecast import green_cost_per_kg, history


def test_history_opening_and_close():
    h = history()
    assert h["opening"] == 3_007_871
    assert (h["close"]["date"], h["close"]["balance"]) == ("2026-11-30", 2_077_962)
    assert [d["gap"] for d in h["dips"]] == [1_075_942, 1_056_797, 987_888]


def test_green_cost_per_kg_from_bluebell_bills():
    g = green_cost_per_kg()
    assert (g["pence"], g["kg"], g["net"]) == (839, 1670, 1_400_400)


def test_lowest_balance_with_and_without_deal():
    s = build()["series"]
    assert min(s["without_deal"]) == -88_419
    assert s["low_point"] == {"date": "2027-03-11", "pence": -910_481, "series": "with_deal"}
