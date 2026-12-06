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
    for p in (dep("2026-11-01"), dep("2026-10-05", prop="Flat 3"), dep("2026-09-27")):
        [c] = deposit_protection([dep()], [p], as_of="2026-12-06", name="A")
        assert c["severity"] == "red" and c["rule"] == RULE


def test_one_protection_covers_one_whole_deposit():
    two = [dep(prop=None), dep("2026-10-02", prop=None)]
    [c] = deposit_protection(two, [dep("2026-10-10", prop=None)], as_of="2026-12-06", name="A")
    assert c["deadline"] == "2026-11-01"
    assert len(deposit_protection([dep()], [dep("2026-10-10", 50_000)], as_of="2026-12-06", name="A")) == 1  # part only
    small, big = dep(pence=50_000, prop=None), dep("2026-10-02", prop=None)
    [c] = deposit_protection([small, big], [dep("2026-10-10", prop=None)], as_of="2026-12-06", name="A")
    assert c["pence"] == 50_000  # an unnamed payment of £1,000 covers the £1,000 deposit, not the £500 one


def test_run_judges_on_the_run_day(tmp_path):
    res = run(sample_firm_root() / "clients" / "carter", None, tmp_path / "s", today=date(2026, 10, 20))
    assert res["deposit_protection"]["catches"][0]["severity"] == "amber"


def test_inside_the_window_is_amber_and_non_landlords_are_skipped():
    [c] = deposit_protection([dep()], [], as_of="2026-10-15", name="A")
    assert c["severity"] == "amber" and c["deadline"] == "2026-10-31"
    assert deposit_protection([dep()], [], as_of="2026-12-06", name="A", landlord=False) == []


def test_protection_just_before_the_bank_date_or_in_parts_covers_the_deposit():
    """#371: a protection up to 3 days before the bank shows the deposit; #370: parts for one flat add up."""
    assert deposit_protection([dep()], [dep("2026-09-28")], as_of="2026-12-06", name="A") == []
    assert len(deposit_protection([dep()], [dep("2026-09-27")], as_of="2026-12-06", name="A")) == 1
    parts = [dep("2026-10-05", 60_000), dep("2026-10-25", 40_000)]
    assert deposit_protection([dep()], parts, as_of="2026-12-06", name="A") == []
    for short in ([parts[0], dep("2026-10-25", 39_999)], [parts[0], dep("2026-11-01", 40_000)],
                  [parts[0], dep("2026-10-25", 40_000, prop="Flat 3")]):
        [c] = deposit_protection([dep()], short, as_of="2026-12-06", name="A")
        assert c["severity"] == "red"


def test_lead_days_do_not_stretch_or_borrow_protection():
    """Review of #403: a part before the bank date starts the 30 days; an unnamed payment before the deposit
    is not borrowed; a whole payment is preferred to parts so a second deposit keeps its own."""
    early = [dep("2026-09-28", 60_000), dep("2026-10-30", 40_000)]  # money held by 28 Sep: due 28 Oct
    [c] = deposit_protection([dep()], early, as_of="2026-12-06", name="A")
    assert c["severity"] == "red"
    [c] = deposit_protection([dep()], early[:1], as_of="2026-10-29", name="A")  # overdue from 28 Sep, not amber
    assert (c["severity"], c["deadline"]) == ("red", "2026-10-28") and c["sources"] == SRC + SRC
    [c] = deposit_protection([dep()], [dep("2026-09-29", prop=None)], as_of="2026-12-06", name="A")
    assert c["severity"] == "red"
    two = [dep(), dep("2026-10-04", 40_000)]
    paid = [dep("2026-10-05", 40_000), dep("2026-10-10")]
    assert deposit_protection(two, paid, as_of="2026-12-06", name="A") == []
    # an older deposit's part does not backdate the next one: only the £1,500 one is short
    older, newer = dep("2026-09-15", 150_000), dep()
    [c] = deposit_protection([older, newer], [dep("2026-09-28", 60_000), dep("2026-10-31")], as_of="2026-12-06", name="A")
    assert c["pence"] == 150_000
    # ... but once the older deposit is covered, the early part is the newer one's and its 30 days run from it
    covered = [dep("2026-09-16", 150_000), dep("2026-09-28", 60_000), dep("2026-10-31", 40_000)]
    [c] = deposit_protection([older, newer], covered, as_of="2026-12-06", name="A")
    assert (c["pence"], c["deadline"]) == (100_000, "2026-10-28")
    # a same-day deposit is not older: in either order the £1,000 one is due 28 Oct
    same_day, parts = [dep(pence=150_000), newer], [dep("2026-09-28", 60_000), dep("2026-10-31", 40_000)]
    for deps in (same_day, same_day[::-1]):
        got = {c["pence"]: c["deadline"] for c in deposit_protection(deps, parts, as_of="2026-12-06", name="A")}
        assert got[100_000] == "2026-10-28"
