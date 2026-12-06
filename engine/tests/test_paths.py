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
    assert pack_id() != SAMPLE_PACK_ID and tag_sources([{"file": "a.csv"}]) == [{"file": "a.csv", "pack": pack_id()}]


def test_manifest_runs_read_pack_evidence_from_env_pack(monkeypatch, tmp_path):
    monkeypatch.delenv("COUNTERSIGN_PACK", raising=False)
    assert evidence_path(tmp_path, "pack/a.csv") == tmp_path / "pack" / "a.csv"
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path / "other"))
    assert evidence_path(tmp_path, "pack/a.csv") == (tmp_path / "other").resolve() / "a.csv"
    assert evidence_path(tmp_path, "notes/a.txt") == tmp_path / "notes" / "a.txt"
    with pytest.raises(FileNotFoundError, match="other"):  # the empty env pack is read, not the bundled one
        run(sample_firm_root() / "clients" / "larkhall", store_dir=tmp_path / "store")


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


def test_a_dot_slash_pack_path_reads_the_env_pack_and_is_cited_pack_relative(monkeypatch, tmp_path):  # #518
    import json
    from engine.paths import client_paths
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path / "other"))
    assert evidence_path(tmp_path, "./pack/a.csv") == evidence_path(tmp_path, "pack/a.csv") == (tmp_path / "other").resolve() / "a.csv"
    assert evidence_path(tmp_path, "pack//b/./a.csv") == (tmp_path / "other").resolve() / "b" / "a.csv"
    monkeypatch.setenv("COUNTERSIGN_PACK", str(PACK))
    client = tmp_path / "firm" / "clients" / "x"
    client.mkdir(parents=True)
    bank = "pack/clients/larkhall/bank/2026-09.csv"
    client.joinpath("client.json").write_text(json.dumps({"schemaVersion": 1, "id": "x", "evidence": [
        {"kind": "transaction", "path": "./" + bank, "parser": "bank_csv"}]}), encoding="utf-8")
    assert client_paths(client)["evidence"] == {"bank_csv": [bank.removeprefix("pack/")]}


def test_a_pack_parent_path_resolves_beside_the_env_pack_not_the_firm(monkeypatch, tmp_path):  # #518 review
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path / "shared" / "active"))
    pack = (tmp_path / "shared" / "active").resolve()
    for rel in ("pack/../statements/nov.csv", "./pack//../statements/nov.csv", r"pack\..\statements\nov.csv"):
        assert evidence_path(tmp_path / "firm", rel).resolve() == pack.parent / "statements" / "nov.csv", rel
    assert evidence_path(tmp_path / "firm", "pack/") == evidence_path(tmp_path / "firm", "./pack/.") == pack
