"""engine run / engine watch pick the evidence store from the environment (#339): SQLite when COUNTERSIGN_DB is set.
A bank_csv_any file is re-parsed when its saved mapping changes (#348)."""
import json
from datetime import date
from pathlib import Path

import engine.bank_profiles as bp
from engine import run as run_mod
from engine.evidence import FileEvidenceStore
from engine.evidence_sqlite import SqliteEvidenceStore
from engine.intake_cli import submit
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


def test_intake_on_the_db_matches_bank_lines_engine_run_stored(tmp_path, monkeypatch):
    """#444: with COUNTERSIGN_DB set, `engine run` writes the bank lines where intake looks, so a receipt matches."""
    monkeypatch.delenv("COUNTERSIGN_FILES", raising=False)
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    main(["run", "--client", str(CLIENTS / "larkhall"), "--out", str(tmp_path / "out"), "--today", "2026-12-06"])
    m = load_manifest(CLIENTS / "larkhall")
    read = {"supplier": "London Direct", "amount_pence": 8400, "date": "2026-10-03"}
    got = submit(SqliteEvidenceStore(tmp_path / "c.db"), m["firmId"], [m], channel="whatsapp", data=b"photo-1",
                 filename="IMG_1.jpg", client=m["id"], read=read)
    assert got["proposal"]["match"]["bank_line"]["pence"] == 8400


def test_corrected_bank_mapping_reparses_stored_rows(tmp_path, monkeypatch, make):
    """#348: same CSV bytes, corrected column mapping: the next run's rows follow the new mapping."""
    (tmp_path / "firm" / "pack").mkdir(parents=True)
    (tmp_path / "firm" / "pack" / "bank.csv").write_text("Date,Details,Amount,Balance\n03/11/2026,RENT,-950.00,50.00\n")
    d = tmp_path / "firm" / "clients" / "ada"
    d.mkdir(parents=True)
    ev = [{"kind": "transaction", "path": "pack/bank.csv", "parser": "bank_csv_any"}]
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada",
                                               "evidence": ev, "checks": []}), "utf-8")
    store = make(tmp_path / "store")
    monkeypatch.setattr(run_mod, "evidence_store", lambda _: store)
    mapping = {"id": "acme", "match": ["Date", "Details", "Amount"], "date": {"column": "Date", "format": "%d/%m/%Y"},
               "amount": {"column": "Balance"}, "description": "Details"}  # wrong: amount read from Balance
    monkeypatch.setattr(bp, "load_profiles", lambda folder=None: [mapping])
    for want in ((0, 5000), (95000, 0)):
        run_mod.run(d)
        assert [(r.fields["out"], r.fields["in"]) for r in store.rows("t", "ada")] == [want]
        mapping = {**mapping, "amount": {"column": "Amount"}}  # corrected


def test_corrected_manifest_options_reparse_stored_rows(tmp_path, monkeypatch, make):
    """Devin Review on #438: an options edit on unchanged bytes re-parses too, so a lasting store is never stale."""
    (tmp_path / "firm" / "pack").mkdir(parents=True)
    (tmp_path / "firm" / "pack" / "2026-11-18_note.txt").write_text("Paid £50.00 for a client job.", "utf-8")
    d = tmp_path / "firm" / "clients" / "ada"
    d.mkdir(parents=True)
    store = make(tmp_path / "store")
    monkeypatch.setattr(run_mod, "evidence_store", lambda _: store)
    for sender in ("assistant", "client"):
        ev = [{"kind": "message", "path": "pack/2026-11-18_note.txt", "parser": "message", "options": {"sender": sender}}]
        (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada",
                                                   "evidence": ev, "checks": []}), "utf-8")
        run_mod.run(d)
        assert [r.fields["from"] for r in store.rows("t", "ada")] == [sender]
