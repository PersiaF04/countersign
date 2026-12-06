"""engine run / engine watch pick the evidence store from the environment (#339): SQLite when COUNTERSIGN_DB is set."""
import json
from datetime import date
from pathlib import Path

from engine.evidence import FileEvidenceStore
from engine.evidence_sqlite import SqliteEvidenceStore
from engine.paths import sample_firm_root
from engine.run import evidence_store, load_manifest, main
from engine.watch import watch

CLIENTS = sample_firm_root() / "clients"
TODAY = date(2026, 12, 6)


def _catches(out: Path) -> dict:
    return {d.name: json.loads((d / "catches.json").read_text("utf-8")) for d in sorted(out.iterdir()) if d.is_dir()}


def test_factory_reads_the_environment(tmp_path, monkeypatch):
    monkeypatch.delenv("COUNTERSIGN_DB", raising=False)
    assert isinstance(evidence_store(), FileEvidenceStore)
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    s = evidence_store()
    assert isinstance(s, SqliteEvidenceStore) and s.files == tmp_path / "c.db.files"
    monkeypatch.setenv("COUNTERSIGN_FILES", str(tmp_path / "originals"))
    assert evidence_store().files == tmp_path / "originals"
    assert isinstance(evidence_store(tmp_path / "s"), FileEvidenceStore)  # --store still overrides


def test_file_and_sqlite_runs_catch_the_same(tmp_path, monkeypatch):
    monkeypatch.delenv("COUNTERSIGN_FILES", raising=False)
    args = ["--today", "2026-12-06"]
    for c in ("jordan-lee", "carter", "larkhall"):
        main(["run", "--client", str(CLIENTS / c), "--out", str(tmp_path / "file"), "--store", str(tmp_path / c), *args])
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    for _ in range(2):  # a second run reuses the stored rows without doubling them
        for c in ("jordan-lee", "carter", "larkhall"):
            main(["run", "--client", str(CLIENTS / c), "--out", str(tmp_path / "sqlite"), *args])
        assert _catches(tmp_path / "sqlite") == _catches(tmp_path / "file")
    assert any((tmp_path / "c.db.files").rglob("*.csv"))  # originals beside the DB, not in a temp folder


def test_watch_uses_the_db_store(tmp_path, monkeypatch):
    monkeypatch.delenv("COUNTERSIGN_FILES", raising=False)
    monkeypatch.delenv("COUNTERSIGN_DB", raising=False)
    plain = watch(CLIENTS, tmp_path / "a.json", tmp_path / "a", TODAY)
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    assert watch(CLIENTS, tmp_path / "b.json", tmp_path / "b", TODAY) == plain
    assert json.loads((tmp_path / "b" / "watch_failures.json").read_text("utf-8")) == \
        json.loads((tmp_path / "a" / "watch_failures.json").read_text("utf-8"))
    m = load_manifest(CLIENTS / "larkhall")
    assert SqliteEvidenceStore(tmp_path / "c.db").rows(m["firmId"], m["id"])  # the rows stayed in the DB
