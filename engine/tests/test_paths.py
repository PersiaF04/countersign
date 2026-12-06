"""The pack resolver (issue #204): one place finds the pack, and moving it changes no output byte."""
import importlib
import os
import subprocess
import sys

import pytest

from engine.paths import PACK, ROOT, SAMPLE_PACK_ID, evidence_path, pack_id, pack_root, sample_firm_root, tag_sources
from engine.run import run

DATA = ROOT / "web" / "public" / "data"
BUILD_DEAL = ("import json, sys; from engine.build import build; "
              "sys.stdout.buffer.write(json.dumps(build(), indent=1, ensure_ascii=False).encode('utf-8'))")
# Every committed web/public/data file the engine writes, and the module that writes it.
OUTPUTS = {"engine.build": "deal.json", "engine.clients.carter": "carter.json", "engine.clients.hughes": "hughes.json",
           "engine.clients.jordan_lee": "jordan-lee.json", "engine.clients.marram_moth": "marram-moth.json",
           "engine.clients.jordan_receipts": "receipts-jordan-lee.json", "engine.receipts": "receipts.json"}


def test_default_pack_is_in_the_sample_firm(monkeypatch):
    monkeypatch.delenv("COUNTERSIGN_PACK", raising=False)
    assert pack_root() == sample_firm_root() / "pack" == PACK
    assert (sample_firm_root() / "firm.json").exists() and (PACK / "LICENSE").exists()


def test_env_var_moves_the_pack(monkeypatch, tmp_path):
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path))
    assert pack_root() == tmp_path.resolve()


def test_manifest_runs_read_pack_evidence_from_env_pack(monkeypatch, tmp_path):
    monkeypatch.delenv("COUNTERSIGN_PACK", raising=False)
    assert evidence_path(tmp_path, "pack/a.csv") == tmp_path / "pack" / "a.csv"
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path / "other"))
    assert evidence_path(tmp_path, "pack/a.csv") == (tmp_path / "other").resolve() / "a.csv"
    assert evidence_path(tmp_path, "notes/a.txt") == tmp_path / "notes" / "a.txt"
    with pytest.raises(FileNotFoundError, match="other"):  # the empty env pack is read, not the bundled one
        run(sample_firm_root() / "clients" / "larkhall", store_dir=tmp_path / "store")


def test_sources_from_another_pack_carry_its_id(monkeypatch, tmp_path):
    doc = {"figures": [{"sources": [{"file": "a.csv", "row": 2}]}], "file_count": 1}
    monkeypatch.setenv("COUNTERSIGN_PACK", str(PACK))
    assert tag_sources(doc) is doc and pack_id() == SAMPLE_PACK_ID
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path))
    assert tag_sources(doc)["figures"][0]["sources"] == [{"file": "a.csv", "row": 2, "pack": pack_id()}]
    assert pack_id().startswith(tmp_path.name + "-")


def test_deal_json_is_byte_identical_when_built_from_env_pack():
    env = {**os.environ, "COUNTERSIGN_PACK": str(PACK)}
    out = subprocess.run([sys.executable, "-c", BUILD_DEAL], cwd=ROOT, env=env, check=True, capture_output=True)
    assert out.stdout == (DATA / "deal.json").read_bytes()


@pytest.mark.parametrize("module", OUTPUTS)
def test_rebuilt_web_data_is_byte_identical(module, tmp_path, monkeypatch):
    mod, out = importlib.import_module(module), tmp_path / OUTPUTS[module]
    monkeypatch.setattr(mod, "OUT", out)
    if module == "engine.receipts":
        mod.write(out)
    elif module == "engine.build":  # main() also rebuilds every client; write deal.json alone
        out.write_text(mod.json.dumps(mod.build(), indent=1, ensure_ascii=False), encoding="utf-8", newline="\n")
    else:
        mod.main()
    assert out.read_bytes() == (DATA / OUTPUTS[module]).read_bytes(), OUTPUTS[module]
