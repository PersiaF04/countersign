"""Known answer: the Larkhall manifest's cash_forecast matches today's deal.json (issue #202)."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

from engine.paths import sample_firm_root
from engine.run import run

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
