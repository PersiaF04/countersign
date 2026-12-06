"""#385: the missing_receipts check writes receipts-<client>.json and its receipts-chase case entry."""
import json
from datetime import date

from engine import run as run_mod
from engine.evidence import FileEvidenceStore

LARKHALL = {"id": "larkhall-receipts-chase", "firmId": "sample", "file": "../receipts.json", "kind": "receipts-chase"}


def client(tmp_path, lines, monkeypatch):
    (tmp_path / "firm" / "pack").mkdir(parents=True)
    (tmp_path / "firm" / "pack" / "bank.csv").write_text("Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance\n" + lines, "utf-8")
    d = tmp_path / "firm" / "clients" / "ada"
    d.mkdir(parents=True)
    ev = [{"kind": "transaction", "path": "pack/bank.csv", "parser": "bank_csv"}]
    (d / "client.json").write_text(json.dumps({
        "schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada Lovelace", "evidence": ev,
        "checks": [{"check": "missing_receipts", "params": {"name": "Ada"}}]}), "utf-8")
    monkeypatch.setattr(run_mod, "evidence_store", lambda _: FileEvidenceStore(tmp_path / "store"))
    return d


def test_missing_receipts_write_the_chase_and_its_case(tmp_path, monkeypatch):
    out = tmp_path / "out"
    (out / "cases").mkdir(parents=True)
    (out / "cases" / "index.json").write_text(json.dumps({"schemaVersion": 1, "cases": [LARKHALL]}), "utf-8")
    d = client(tmp_path, "03/11/2026,DEB,OFFICE WORLD,42.50,,957.50\n", monkeypatch)
    run_mod.run(d, out, today=date(2026, 12, 6))
    doc = json.loads((out / "receipts-ada.json").read_text("utf-8"))
    (item,) = doc["items"]
    assert (doc["client"], doc["contact"], doc["missing"]) == ("ada", "Ada Lovelace", ["£42.50"])
    assert doc["trigger"]["when"] == "2026-12-06T00:00:00" and doc["checks"] == {"receipt_attached": [0, 1]}
    assert {k: item[k] for k in ("supplier", "date", "status", "receipt")} == {
        "supplier": "OFFICE WORLD", "date": "2026-11-03", "status": "missing", "receipt": None}
    (src,) = item["amount"]["sources"]  # cited by manifest path, stamped with this (non-sample) pack
    assert item["amount"]["pence"] == 4250 and src.pop("pack") and src == {
        "file": "bank.csv", "row": 2, "excerpt": "03/11/2026,DEB,OFFICE WORLD,42.50,,957.50"}
    cases = json.loads((out / "cases" / "index.json").read_text("utf-8"))["cases"]
    assert cases == [LARKHALL, {"id": "ada-receipts-chase", "firmId": "t", "file": "../receipts-ada.json",
                                "kind": "receipts-chase"}]


def test_nothing_missing_removes_the_chase(tmp_path, monkeypatch):
    out = tmp_path / "out"
    d = client(tmp_path, "03/11/2026,DEB,OFFICE WORLD,42.50,,957.50\n", monkeypatch)
    run_mod.run(d, out, today=date(2026, 12, 6))
    assert (out / "receipts-ada.json").is_file()
    m = json.loads((d / "client.json").read_text("utf-8"))
    m["checks"][0]["params"]["min_pence"] = 5000  # below it: nothing to chase
    (d / "client.json").write_text(json.dumps(m), "utf-8")
    run_mod.run(d, out, today=date(2026, 12, 6))
    assert not (out / "receipts-ada.json").exists()
    assert json.loads((out / "cases" / "index.json").read_text("utf-8"))["cases"] == []


def test_a_chase_built_elsewhere_under_the_same_id_is_kept(tmp_path):
    (tmp_path / "cases").mkdir()
    own = {**LARKHALL, "id": "ada-receipts-chase"}
    (tmp_path / "cases" / "index.json").write_text(json.dumps({"schemaVersion": 1, "cases": [own]}), "utf-8")
    run_mod.write_chase(tmp_path, {"id": "ada", "firmId": "t"}, {"items": []})
    assert not (tmp_path / "receipts-ada.json").exists()
    assert json.loads((tmp_path / "cases" / "index.json").read_text("utf-8"))["cases"] == [own]
