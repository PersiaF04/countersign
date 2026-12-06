"""#332: the Larkhall manifest lists bank_change; `python -m engine run` holds BCI-5549 and leaves deal.json alone."""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

from engine.build import build
from engine.catches.rank import rank
from engine.paths import sample_firm_root, tag_sources

ROOT = Path(__file__).resolve().parents[2]
DEAL = ROOT / "web" / "public" / "data" / "deal.json"


def test_larkhall_run_holds_bci_5549_and_deal_json_is_unchanged(tmp_path):
    before = DEAL.read_bytes()
    subprocess.run([sys.executable, "-m", "engine", "run", "--client", str(sample_firm_root() / "clients" / "larkhall"),
                    "--out", str(tmp_path), "--store", str(tmp_path / "store"), "--today", "2026-12-01"],
                   cwd=ROOT, check=True, capture_output=True)
    out = tmp_path / "larkhall"
    caught = json.loads((out / "bank_change.json").read_text("utf-8"))["catches"]
    ranked = json.loads((out / "catches.json").read_text("utf-8"))
    assert ranked == rank(caught, date(2026, 12, 1))  # ranked with every other check's catches (none today)
    (a,) = [c for c in ranked if c["invoice"] == "BCI-5549"]
    assert (a["severity"], a["pence"], a["deadline"], a["new_account"]) == ("red", 432_400, "2026-12-09", "12-39-99 99887766")
    assert "£4,324.00" in a["detail"] and a["sender"] == "accounts@bluebell-coffee.test"
    assert [s["row"] for s in a["sources"]][0] == "bank-update-20261120@bluebell-coffee.test"
    assert DEAL.read_bytes() == before
    assert json.dumps(tag_sources(build()), indent=1, ensure_ascii=False).encode() == before.replace(b"\r\n", b"\n")
