"""Known answers: Jordan Lee and Helen Carter run from their client.json through the generic catches (issue #202)."""
import json
from datetime import date
from pathlib import Path

from engine.paths import sample_firm_root
from engine.run import main, run

CLIENTS = sample_firm_root() / "clients"


def test_jordan_vat_threshold_and_assistant_contradiction(tmp_path):
    res = run(CLIENTS / "jordan-lee", tmp_path / "out", tmp_path / "store", today=date(2026, 12, 6))
    [vat] = res["vat_threshold"]["catches"]
    assert vat["id"] == "vat.threshold" and vat["severity"] == "red"
    assert vat["deadline"] == "2026-11-30" and vat["pence"] == 9_130_000
    [a] = res["assistant_contradiction"]["catches"]
    assert a["pence"] == 300_000 and a["date"] == "2026-11-06"
    assert any("FPI J LEE" in s["excerpt"] for s in a["sources"])  # the bank line from the November statement


def test_jordan_catches_json_puts_vat_first(tmp_path):
    main(["run", "--client", str(CLIENTS / "jordan-lee"), "--out", str(tmp_path), "--store", str(tmp_path / "s"),
          "--today", "2026-12-06"])
    ranked = json.loads((tmp_path / "jordan-lee" / "catches.json").read_text("utf-8"))
    assert [c["id"] for c in ranked] == ["vat.threshold", "assistant.contradicts:2026-11-06:300000"]


def test_carter_tax_pot_matches_carter_on_property(tmp_path):
    res = run(CLIENTS / "carter", tmp_path / "out", tmp_path / "store")["tax_pot"]
    assert sum(r["pence"] for r in res["rows"]) == 7_560_000
    assert res["pot_pence"] == res["rows"][-1]["pot_pence"] == 1_825_564  # £18,255.64, as carter.py's on_property
    ranked = json.loads((tmp_path / "out" / "carter" / "catches.json").read_text("utf-8"))
    assert [c["kind"] for c in ranked] == ["deposit.unprotected"]


def test_committed_catches_match_the_engine(tmp_path):
    """web/public/data/<client>/catches.json is what `python -m engine run --today 2026-12-06` writes."""
    web = Path(__file__).resolve().parents[2] / "web" / "public" / "data"
    for client in ("jordan-lee", "carter", "larkhall"):
        main(["run", "--client", str(CLIENTS / client), "--out", str(tmp_path), "--store", str(tmp_path / client),
              "--today", "2026-12-06"])
        got = json.loads((tmp_path / client / "catches.json").read_text("utf-8"))
        assert json.loads((web / client / "catches.json").read_text("utf-8")) == got, client
