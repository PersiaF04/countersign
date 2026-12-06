from datetime import date

from engine.catches.deposit_protection import RULE, deposit_protection
from engine.clients.carter import build
from engine.paths import sample_firm_root
from engine.run import run

SRC = [{"file": "t.pdf", "page": 1, "excerpt": "Deposit 1,000.00"}]


def dep(d="2026-10-01", pence=100_000, prop="Flat 1"):
    return {"date": d, "pence": pence, "property": prop, "sources": SRC}


def test_helen_flat2_matches_carter_case_alert(tmp_path):
    """`python -m engine run --client carter` gives carter.py's deposit alert: same pence, severity, rule and sources."""
    case = build()["alerts"][0]
    [c] = run(sample_firm_root() / "clients" / "carter", tmp_path / "out", tmp_path / "s",
              today=date(2026, 12, 6))["deposit_protection"]["catches"]
    assert c["kind"] == case["id"] == "deposit.unprotected"
    assert (c["severity"], c["pence"], c["rule"]) == (case["severity"], case["amount"]["pence"], case["rule"])
    assert c["pence"] == 248_077 and c["deadline"] == "2026-10-31" and c["sources"] == case["sources"]
    assert "£2,480.77 to £7,442.31" in c["detail"]


def test_protected_within_30_days_is_not_a_catch():
    assert deposit_protection([dep()], [dep("2026-10-31")], as_of="2026-12-06", name="A") == []
    assert deposit_protection([dep()], [{**dep("2026-10-20", prop=None)}], as_of="2026-12-06", name="A") == []  # by amount


def test_late_or_other_flat_protection_is_still_red():
    for p in (dep("2026-11-01"), dep("2026-10-05", prop="Flat 3"), dep("2026-09-30")):
        [c] = deposit_protection([dep()], [p], as_of="2026-12-06", name="A")
        assert c["severity"] == "red" and c["rule"] == RULE


def test_inside_the_window_is_amber_and_non_landlords_are_skipped():
    [c] = deposit_protection([dep()], [], as_of="2026-10-15", name="A")
    assert c["severity"] == "amber" and c["deadline"] == "2026-10-31"
    assert deposit_protection([dep()], [], as_of="2026-12-06", name="A", landlord=False) == []
