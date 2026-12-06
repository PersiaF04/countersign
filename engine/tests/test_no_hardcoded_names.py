"""Firm and reviewer names come from firm.json, not code (issue #200, Phase 1 step 1)."""
import json
import re
import subprocess
from pathlib import Path

import pytest

from engine.firm import SAMPLE, load_firm

ROOT = Path(__file__).resolve().parents[2]
SCOPE = ("web/app/", "web/components/", "web/lib/", "engine/")
SKIP = ("data/", "samples/", "engine/clients/", "/tests/", "/test/", "/e2e/")

# Ratchet: files that still hard-code a sample firm or reviewer name. It only goes down; lower it as you fix them.
# Started at 5 (engine/CONTRACT.md, engine/receipts.py, web/app/api/draft/route.ts, web/lib/cases.ts,
# web/lib/firm.ts); this PR fixed all but:
#   engine/CONTRACT.md
RATCHET = 1


def names() -> list[str]:
    firm = load_firm(SAMPLE)
    people = {p.name for p in firm.reviewers} | {p.name.split()[0] for p in firm.reviewers}
    return [firm.name, *sorted(people)]


def offenders() -> list[str]:
    files = subprocess.run(["git", "ls-files", *SCOPE], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    pattern = re.compile("|".join(rf"\b{re.escape(n)}\b" for n in names()))
    out = []
    for f in files.splitlines():
        if f.endswith(".json") or ".test." in f or any(s in f"/{f}" for s in SKIP):
            continue
        try:
            text = (ROOT / f).read_text(encoding="utf-8")
        except (UnicodeDecodeError, FileNotFoundError):
            continue
        if pattern.search(text):
            out.append(f)
    return out


def test_names_only_in_firm_config():
    found = offenders()
    assert len(found) <= RATCHET, f"{len(found)} files hard-code firm or reviewer names (ratchet {RATCHET}): {found}"


def test_load_firm_reads_the_sample_and_env(tmp_path, monkeypatch):
    firm = load_firm()
    assert firm.name == "Keane & Keith" and firm.sample and firm.by_role("preparer").name == "Tom"
    other = tmp_path / "firm.json"
    other.write_text(json.dumps({**json.loads(SAMPLE.read_text()), "name": "Other LLP"}), encoding="utf-8")
    monkeypatch.setenv("COUNTERSIGN_FIRM", str(other))
    assert load_firm().name == "Other LLP"


def test_load_firm_rejects_unknown_schema(tmp_path):
    bad = tmp_path / "firm.json"
    bad.write_text(json.dumps({**json.loads(SAMPLE.read_text()), "schemaVersion": 2}), encoding="utf-8")
    with pytest.raises(ValueError, match="schemaVersion"):
        load_firm(bad)
