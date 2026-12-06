"""Known answer: the Larkhall manifest's cash_forecast matches today's deal.json (issue #202)."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from engine.evidence import FileEvidenceStore
from engine.paths import SAMPLE_PACK_ID, pack_id, sample_firm_root
from engine.run import load_manifest, run

ROOT = Path(__file__).resolve().parents[2]
CLIENT = sample_firm_root() / "clients" / "larkhall"


def expected() -> dict:
    deal = json.loads((ROOT / "web" / "public" / "data" / "deal.json").read_text(encoding="utf-8"))
    return {f["id"]: f["pence"] for f in deal["figures"]}


def test_cash_forecast_matches_deal_json(tmp_path):
    res = run(CLIENT, tmp_path / "out", tmp_path / "store")["cash_forecast"]
    want = expected()
    assert res["low_with_deal"]["pence"] == want["cash.low.with_deal"] == -910_481
    assert res["close"]["pence"] == want["bank.close_30nov"] == 2_077_962
    assert res["close"]["source"]["row"] == 77
    # #202: the deal inputs come from the evidence, not the manifest, each with the rows it was read from.
    params = load_manifest(CLIENT)["checks"][0]["params"]
    assert not {"green_pence", "price_pence", "kg_per_month", "payment_days", "start"} & params.keys()
    got = res["inputs"]
    assert (got["green"]["pence"], got["green"]["kg"], got["green"]["net_pence"]) == (want["green.cost_per_kg"], 1670, 1_400_400)
    assert [s["excerpt"][:8] for s in got["green"]["sources"]] == ["BCI-5478", "BCI-5512", "BCI-5549"]
    assert got["price"]["pence"] == want["deal.price_per_kg"] == 1950 and got["price"]["sources"][0]["row"] == "p1l33"
    assert {k: got["offer"][k] for k in ("kg_per_month", "start", "payment_days", "months")} == \
        {"kg_per_month": 1400, "start": "2027-01-11", "payment_days": 60, "months": 12}
    written = json.loads((tmp_path / "out" / "larkhall" / "cash_forecast.json").read_text("utf-8"))
    assert written["low_with_deal"] == res["low_with_deal"]


def test_rerun_with_same_store_does_not_double_rows(tmp_path):
    a = run(CLIENT, store_dir=tmp_path / "store")["cash_forecast"]
    b = run(CLIENT, store_dir=tmp_path / "store")["cash_forecast"]
    assert a["series"] == b["series"]


def test_bad_schema_version_is_refused(tmp_path):
    (tmp_path / "client.json").write_text(json.dumps({"schemaVersion": 2}), "utf-8")
    with pytest.raises(ValueError, match="schemaVersion"):
        run(tmp_path)


def test_cli_writes_check_json(tmp_path):
    subprocess.run([sys.executable, "-m", "engine", "run", "--client", str(CLIENT), "--out", str(tmp_path),
                    "--store", str(tmp_path / "store")], cwd=ROOT, check=True, capture_output=True)
    assert (tmp_path / "larkhall" / "cash_forecast.json").exists()


def test_revised_pack_supersedes_the_old_file_in_a_reused_store(tmp_path):
    """#297: a changed bank file replaces its earlier version in a reused store; the old one stays for audit."""
    bank = tmp_path / "firm" / "pack" / "clients" / "larkhall" / "bank"
    for ev in load_manifest(CLIENT)["evidence"]:
        (tmp_path / "firm" / ev["path"]).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(sample_firm_root() / ev["path"], tmp_path / "firm" / ev["path"])
    store, firm = FileEvidenceStore(tmp_path / "store"), tmp_path / "firm"
    a = run(CLIENT, store_dir=store.root, root=firm)["cash_forecast"]
    n = len(store.rows("sample", "larkhall"))
    nov = bank / "2026-11.csv"
    nov.write_bytes(nov.read_bytes().replace(b",20779.62\r\n", b",20779.99\r\n"))
    sep = bank / "2026-09.csv"  # a revised earlier month keeps its place: Nov still closes the series
    sep.write_bytes(sep.read_bytes().replace(b"CORNER CUP LCR-1179", b"CORNER CUP LTD LCR-1179"))
    b = run(CLIENT, store_dir=store.root, root=firm)["cash_forecast"]
    assert (a["close"]["pence"], b["close"]["pence"]) == (2_077_962, 2_077_999)
    old, new = a["close"]["source"]["file_id"], b["close"]["source"]["file_id"]
    rows = store.rows("sample", "larkhall")
    assert len(rows) == n and old not in {r.file_id for r in rows}
    index = json.loads((store.root / "sample" / "larkhall" / "index.json").read_text("utf-8"))
    assert [e.get("superseded_by") for e in index.values() if e["file_id"] == old] == [{"pack/clients/larkhall/bank/2026-11.csv": new}]
    assert old in {r.file_id for r in store.rows("sample", "larkhall", history=True)}  # kept for audit
    # Sources from a pack other than the bundled sample carry its id; the sample's stay as they were.
    assert b["close"]["source"]["pack"] == pack_id(firm / "pack") != SAMPLE_PACK_ID
    assert "pack" not in run(CLIENT, store_dir=tmp_path / "s2")["cash_forecast"]["close"]["source"]
