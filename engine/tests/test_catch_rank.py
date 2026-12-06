from datetime import date

from engine.catches.rank import rank, score

TODAY = date(2026, 12, 6)


def fig(pence):
    return {"id": "x", "label": "x", "pence": pence, "display": f"£{pence / 100:,.2f}", "sources": []}


# The pack's real catches, reduced to the fields ranking reads.
BLUEBELL = {"id": "phish.bluebell", "severity": "red", "amount": fig(432_400), "deadline": "2026-12-09"}
VAT = {"id": "vat.threshold", "severity": "red", "pence": 9_130_000, "deadline": "2026-11-30"}
ASSISTANT = {"id": "assistant.contradicts", "severity": "amber", "amount": fig(300_000), "deadline": None}


def ids(catches):
    return [c["id"] for c in catches]


def test_pack_catches_known_answer_overdue_red_first():
    # Jordan's VAT deadline (30 Nov) has passed by 6 Dec: overdue is the most urgent red,
    # then Bluebell's £4,324.00 due 9 Dec, then the amber assistant contradiction with no deadline.
    assert ids(rank([ASSISTANT, BLUEBELL, VAT], TODAY)) == ["vat.threshold", "phish.bluebell", "assistant.contradicts"]


def test_amber_with_near_deadline_stays_below_any_red():
    amber_today = {"id": "a", "severity": "amber", "pence": 10_000_000, "deadline": "2026-12-06"}
    red_none = {"id": "z", "severity": "red", "pence": 1, "deadline": None}
    assert ids(rank([amber_today, red_none], TODAY)) == ["z", "a"]


def test_no_deadline_sorts_after_any_deadline_then_by_money():
    far = {"id": "far", "severity": "red", "pence": 1, "deadline": "2027-12-31"}
    big = {"id": "big", "severity": "red", "pence": 500_000, "deadline": None}
    small = {"id": "small", "severity": "red", "amount": fig(100), "deadline": None}
    none = {"id": "none", "severity": "red", "deadline": None}
    assert ids(rank([none, small, big, far], TODAY)) == ["far", "big", "small", "none"]


def test_equal_everything_breaks_ties_by_id_and_is_stable():
    a = {"id": "b.two", "severity": "amber", "pence": 5, "deadline": "2026-12-10"}
    b = {"id": "a.one", "severity": "amber", "pence": 5, "deadline": "2026-12-10"}
    assert ids(rank([a, b], TODAY)) == ids(rank([b, a], TODAY)) == ["a.one", "b.two"]


def test_same_deadline_larger_money_first_and_input_untouched():
    small = {"id": "a", "severity": "red", "pence": 100, "deadline": "2026-12-10"}
    large = {"id": "b", "severity": "red", "pence": -900, "deadline": "2026-12-10"}
    given = [small, large]
    assert ids(rank(given, TODAY)) == ["b", "a"] and given == [small, large]


def test_score_shape():
    assert score(VAT, TODAY) == (0, -6, -9_130_000, "vat.threshold")
    assert score(ASSISTANT, TODAY) == (1, float("inf"), -300_000, "assistant.contradicts")
