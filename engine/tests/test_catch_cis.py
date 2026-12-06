import pytest

from engine.catches.cis_verification import RULE, cis_verification
from engine.clients.hughes import build
from engine.paths import sample_firm_root
from engine.run import main, run

SRC = [{"file": "hmrc.pdf", "page": 1, "excerpt": "registered"}]


def pay(labour, deducted, gross=None):
    gross = gross or labour
    return {"invoice": f"INV-{labour}", "gross": gross, "labour": labour, "net": gross - deducted, "sources": []}


def test_hughes_matches_hughes_case_alert(tmp_path, capsys):
    """`python -m engine run --client hughes` gives hughes.py's cis.wrong_verification: same pence, severity, rule, sources."""
    case = build()["alerts"][0]
    main(["run", "--client", str(sample_firm_root() / "clients" / "hughes"), "--out", str(tmp_path), "--store", str(tmp_path / "s")])
    assert "hughes/cis_verification" in capsys.readouterr().out
    [c] = run(sample_firm_root() / "clients" / "hughes", None, tmp_path / "s2")["cis_verification"]["catches"]
    assert c["kind"] == case["id"] == "cis.wrong_verification"
    assert (c["severity"], c["pence"], c["rule"], c["sources"]) == (case["severity"], case["amount"]["pence"], case["rule"], case["sources"])
    assert c["pence"] == 57_800 and [p["invoice"] for p in c["payments"]] == ["HB-0425", "HB-0430", "HB-0435", "HB-0440"]
    assert {p["rate_taken"] for p in c["payments"]} == {30.0} and "at 30%" in c["title"]


@pytest.mark.parametrize("status,rate", [("gross", 0), ("registered", 20), ("unmatched", 30)])
def test_the_verified_rate_is_not_a_catch(status, rate):
    assert cis_verification([pay(100_000, rate * 1000, gross=120_000)], status=status, name="A", contractor="B",
                            verification_sources=SRC) == []


def test_over_and_under_deduction_are_red():
    [c] = cis_verification([pay(100_000, 30_000)], status="registered", name="A", contractor="B", verification_sources=SRC)
    assert c["severity"] == "red" and c["pence"] == 10_000 and c["rule"] == RULE and c["sources"] == SRC
    [c] = cis_verification([pay(100_000, 20_000)], status="gross", name="A", contractor="B", verification_sources=SRC)
    assert c["pence"] == 20_000 and c["action"].startswith("Ask B to refund £200.00")
    [c] = cis_verification([pay(100_000, 20_000)], status="unmatched", name="A", contractor="B", verification_sources=SRC)
    assert c["pence"] == 10_000 and "under-deducted £100.00" in c["action"] and c["id"] == "cis.wrong_rate:B:under"


def test_opposite_errors_do_not_cancel_and_materials_only_does_not_crash():
    both = [pay(100_000, 30_000), pay(100_001, 10_000)]
    [c] = cis_verification(both, status="registered", name="A", contractor="B", verification_sources=SRC)
    assert c["pence"] == 20_000 and "refund £100.00" in c["action"] and "under-deducted £100.00" in c["action"]
    [c] = cis_verification([{**pay(1, 5_000, gross=50_000), "labour": 0}], status="registered", name="A", contractor="B",
                           verification_sources=SRC)
    assert c["pence"] == 5_000 and "on materials" in c["title"]


def test_each_payment_is_judged_at_the_status_on_its_date():
    """#372: unmatched until a mid-year re-verification, registered after. A payment at the old rate is right
    before it and wrong after it; an undated payment is judged at the single status."""
    hist = [{"date": "2025-05-01", "status": "unmatched"}, {"date": "2025-10-01", "status": "registered"}]
    paid = lambda d, rate: {**pay(100_000, rate * 1000), "invoice": d, "date": d}
    ok = [paid("2025-06-15", 30), paid("2025-11-15", 20)]
    assert cis_verification(ok, status="registered", name="A", contractor="B", verification_sources=SRC,
                            verifications=hist) == []
    [c] = cis_verification(ok + [paid("2025-12-15", 30)], status="registered", name="A", contractor="B",
                           verification_sources=SRC, verifications=hist)
    assert c["pence"] == 10_000 and [p["invoice"] for p in c["payments"]] == ["2025-12-15"]
    assert "verified at 20%" in c["title"]
    [c] = cis_verification([pay(100_000, 30_000)], status="registered", name="A", contractor="B",
                           verification_sources=SRC, verifications=hist)
    assert c["pence"] == 10_000


def test_runner_dates_each_payment_by_its_bank_credit():
    """Review of #407: the manifest check dates payments from the bank line, so a June credit at 30% is judged unmatched."""
    from engine.evidence import Row
    from engine.run import cis_verification as manifest_check
    row = Row("f", "c", "transaction", {"date": "2025-06-15", "pence": 70_000, "payee": "HALLAM INV-1"},
              "file", "h", 1, "")
    params = {"invoices": [{"invoice": "INV-1", "gross": 100_000, "labour": 100_000, "sources": []}],
              "status": "registered", "name": "A", "contractor": "B", "verification_sources": SRC,
              "verifications": [{"date": "2025-05-01", "status": "unmatched"}, {"date": "2025-10-01", "status": "registered"}]}
    assert manifest_check([row], params)["catches"] == []
    assert len(manifest_check([row], {**params, "verifications": []})["catches"]) == 1
