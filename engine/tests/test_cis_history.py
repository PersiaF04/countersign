"""#437: a client's dated HMRC verification history, listed as evidence, decides each payment's rate."""
import json
import shutil
from pathlib import Path

import pytest

from engine.cis_history import parse_cis_verifications
from engine.paths import sample_firm_root
from engine.run import run

HUGHES = sample_firm_root() / "clients" / "hughes"
FIXTURE = Path(__file__).parent / "fixtures" / "cis" / "hughes_verifications.csv"


def test_parser_maps_hmrc_statuses_and_keeps_the_line():
    assert parse_cis_verifications(FIXTURE) == [
        ({"date": "2022-03-14", "status": "registered", "number": "V9012345001"}, 2, "2022-03-14 net20 V9012345001"),
        ({"date": "2026-11-01", "status": "unmatched", "number": "V9012345099"}, 3, "2026-11-01 net30 V9012345099"),
    ]


@pytest.mark.parametrize("row,why", [("2026-01-01,net25,V1", "net25"), ("2026-2-01,net20,V1", "YYYY-MM-DD"),
                                     ("2026-02-30,net20,V1", "day is out of range")])
def test_parser_rejects_an_unknown_status_or_a_non_iso_date(tmp_path, row, why):
    (bad := tmp_path / "v.csv").write_text(f"date,status,verification_number\n{row}\n", "utf-8")
    with pytest.raises(ValueError, match=why):
        parse_cis_verifications(bad)


def test_parser_reads_a_csv_saved_with_a_bom(tmp_path):
    (bom := tmp_path / "v.csv").write_text(FIXTURE.read_text("utf-8"), "utf-8-sig")
    assert parse_cis_verifications(bom) == parse_cis_verifications(FIXTURE)


def test_reverified_hughes_alerts_only_payments_before_the_change(tmp_path, monkeypatch):
    """Sam is net20 until HMRC re-verifies him at net30 on 1 Nov 2026: Brixmoor's 30% on HB-0425 (16 Oct) and
    HB-0430 (30 Oct) is over-deducted, while HB-0435 and HB-0440 (13 and 27 Nov) are right."""
    monkeypatch.setenv("COUNTERSIGN_PACK", str(sample_firm_root() / "pack"))
    client = tmp_path / "firm" / "clients" / "hughes"
    (client / "cis").mkdir(parents=True)
    shutil.copy(FIXTURE, client / "cis" / "verifications.csv")
    m = json.loads((HUGHES / "client.json").read_text("utf-8"))
    m["evidence"].append({"kind": "verification", "path": "clients/hughes/cis/verifications.csv",
                          "parser": "cis_verifications"})
    (client / "client.json").write_text(json.dumps(m), "utf-8")
    [c] = run(client, None, tmp_path / "s")["cis_verification"]["catches"]
    assert [p["invoice"] for p in c["payments"]] == ["HB-0425", "HB-0430"]
    assert "verified at 20%" in c["title"] and "status when paid was registered" in c["detail"]
    assert c["pence"] == (150_000 + 142_000) * 10 // 100  # 30% taken where 20% was due, on labour only
    assert [s["excerpt"] for s in c["sources"][-2:]] == ["2022-03-14 net20 V9012345001", "2026-11-01 net30 V9012345099"]


def test_without_a_history_sams_catch_is_unchanged(tmp_path):
    [c] = run(HUGHES, None, tmp_path / "s")["cis_verification"]["catches"]
    assert c["pence"] == 57_800 and len(c["payments"]) == 4
