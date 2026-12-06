"""The pack resolver (issue #204): one place finds the pack, and moving it changes no output byte."""
import os
import subprocess
import sys

from engine.paths import PACK, ROOT, pack_root, sample_firm_root

DEAL = ROOT / "web" / "public" / "data" / "deal.json"
BUILD_DEAL = ("import json, sys; from engine.build import build; "
              "sys.stdout.buffer.write(json.dumps(build(), indent=1, ensure_ascii=False).encode('utf-8'))")


def test_default_pack_and_sample_firm(monkeypatch):
    monkeypatch.delenv("COUNTERSIGN_PACK", raising=False)
    assert pack_root() == ROOT / "data" / "pack" == PACK
    assert (sample_firm_root() / "firm.json").exists()


def test_env_var_moves_the_pack(monkeypatch, tmp_path):
    monkeypatch.setenv("COUNTERSIGN_PACK", str(tmp_path))
    assert pack_root() == tmp_path.resolve()


def test_deal_json_is_byte_identical_when_built_from_env_pack():
    env = {**os.environ, "COUNTERSIGN_PACK": str(PACK)}
    out = subprocess.run([sys.executable, "-c", BUILD_DEAL], cwd=ROOT, env=env, check=True, capture_output=True)
    assert out.stdout == DEAL.read_bytes()
