import errno
import json
import multiprocessing
import os
import shutil
import threading
import time
from pathlib import Path

import pytest

from engine.bank import read_bank
from engine.paths import PACK
from engine.evidence import FileEvidenceStore, parse_bank_csv
from engine.evidence_sqlite import SqliteEvidenceStore

from conftest import ADAPTERS  # engine/tests/conftest.py; `make` runs each test against every adapter

BANK = "clients/larkhall/bank/2026-11.csv"


@pytest.fixture
def csv_copy(tmp_path):
    dst = tmp_path / "in" / "bank.csv"
    dst.parent.mkdir()
    shutil.copyfile(PACK / BANK, dst)
    return dst


def put(store, path, firm="kk"):
    return store.put_file(firm, "larkhall", path, "transaction", parse_bank_csv)


def test_same_hash_is_a_no_op(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    a = put(store, csv_copy)
    n = len(store.rows("kk", "larkhall"))
    assert put(store, csv_copy) == a
    assert len(store.rows("kk", "larkhall")) == n


def test_changed_file_gets_new_id(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    a = put(store, csv_copy)
    csv_copy.write_bytes(csv_copy.read_bytes() + b"\r\n")
    b = put(store, csv_copy)
    assert a != b
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {a, b}


def test_entry_stored_before_297_is_superseded_by_its_revision(tmp_path, csv_copy):
    store, same = FileEvidenceStore(tmp_path / "ev"), tmp_path / "bank.csv"  # same name, other folder
    same.write_bytes(csv_copy.read_bytes() + b"\r\n")
    a, s = put(store, csv_copy), put(store, same)  # no manifest path, as every entry was before #297
    def put_at(p, at): return store.put_file("kk", "larkhall", p, "transaction", parse_bank_csv, logical_path=at)
    assert put_at(same, "pack/sep/bank.csv") == s and {r.file_id for r in store.rows("kk", "larkhall")} == {a, s}
    csv_copy.write_bytes(csv_copy.read_bytes() + b"\r\n\r\n")
    b = put_at(csv_copy, "pack/in/bank.csv")
    assert a != b and {r.file_id for r in store.rows("kk", "larkhall")} == {s, b}


def test_identical_files_at_two_paths_share_one_entry_until_one_is_revised(tmp_path, csv_copy, make):
    """#323: one entry is current for both paths; revising one supersedes it for that path only."""
    store, twin = make(tmp_path / "ev"), tmp_path / "twin.csv"
    twin.write_bytes(csv_copy.read_bytes())
    def put_at(p, at): return store.put_file("kk", "larkhall", p, "transaction", parse_bank_csv, logical_path=at)
    def index(): return json.loads((tmp_path / "ev" / "kk" / "larkhall" / "index.json").read_text("utf-8"))
    file = isinstance(store, FileEvidenceStore)  # the index layout is the file adapter's own
    a = put_at(csv_copy, "pack/a.csv")
    assert put_at(twin, "pack/b.csv") == a and put_at(csv_copy, "pack/a.csv") == a
    assert not file or [e["paths"] for e in index().values()] == [["pack/a.csv", "pack/b.csv"]]
    n = len(store.rows("kk", "larkhall"))
    csv_copy.write_bytes(csv_copy.read_bytes() + b"\r\n")
    b = put_at(csv_copy, "pack/a.csv")
    for _ in range(2):  # a rerun of the whole manifest changes nothing
        assert (put_at(csv_copy, "pack/a.csv"), put_at(twin, "pack/b.csv")) == (b, a)
    rows = store.rows("kk", "larkhall")
    assert len(rows) == 2 * n and {r.file_id for r in rows} == {a, b}
    old = file and next(e for e in index().values() if e["file_id"] == a)
    assert not file or (old["paths"], old["superseded_by"]) == (["pack/b.csv"], {"pack/a.csv": b})
    twin.write_bytes(twin.read_bytes() + b"\r\n\r\n")
    c = put_at(twin, "pack/b.csv")
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {b, c}
    assert {r.file_id for r in store.rows("kk", "larkhall", history=True)} == {a, b, c}
    old = file and next(e for e in index().values() if e["file_id"] == a)
    assert not file or (old["paths"], old["superseded_by"]) == ([], {"pack/a.csv": b, "pack/b.csv": c})


def test_entry_with_one_path_from_before_323_is_still_read(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    a, f = put(store, csv_copy), tmp_path / "ev" / "kk" / "larkhall" / "index.json"
    f.write_text(json.dumps({h: {**e, "path": "pack/a.csv"} for h, e in json.loads(f.read_text("utf-8")).items()}))
    csv_copy.write_bytes(csv_copy.read_bytes() + b"\r\n")
    b = store.put_file("kk", "larkhall", csv_copy, "transaction", parse_bank_csv, logical_path="pack/a.csv")
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {b}
    assert [e.get("superseded_by") for e in json.loads(f.read_text("utf-8")).values()] == [{"pack/a.csv": b}, None]


def test_firms_never_see_each_others_rows(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    put(store, csv_copy, firm="firm-a")
    assert store.rows("firm-b", "larkhall") == []
    with pytest.raises(ValueError):
        store.rows("../firm-a", "larkhall")
    if not isinstance(store, FileEvidenceStore):
        return
    # Rows stamped firm-a but planted in firm-b's folder are still filtered out at the port.
    planted = tmp_path / "ev" / "firm-b" / "larkhall"
    planted.mkdir(parents=True)
    shutil.copyfile(tmp_path / "ev" / "firm-a" / "larkhall" / "rows.jsonl", planted / "rows.jsonl")
    assert store.rows("firm-b", "larkhall") == []


def test_bank_rows_match_bank_loader(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    fid = put(store, csv_copy)
    rows = store.rows("kk", "larkhall", kind="transaction")
    today = read_bank(BANK)
    assert len(rows) == len(today)
    assert sum(r.fields["in"] - r.fields["out"] for r in rows) == sum(t["in"] - t["out"] for t in today)
    assert rows[-1].fields["balance"] == 2_077_962
    pilgrim = next(r for r in rows if r.fields["in"] == 221_720)
    assert pilgrim.locator == 17 and "PILGRIM" in pilgrim.excerpt and pilgrim.file_id == fid
    assert all(len(r.content_hash) == 64 and len(r.excerpt) <= 200 for r in rows)
    assert store.rows("kk", "larkhall", kind="document") == []


def test_rebuild_gives_identical_rows(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    put(store, csv_copy)
    before = store.rows("kk", "larkhall")
    shutil.rmtree(tmp_path / "ev")
    store = make(tmp_path / "ev")
    put(store, csv_copy)
    assert store.rows("kk", "larkhall") == before


def test_original_bytes_round_trip_once_per_hash(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    fid = put(store, csv_copy)
    put(store, csv_copy)
    assert store.open_file("kk", "larkhall", fid) == csv_copy.read_bytes()
    files = list((tmp_path / "ev").rglob("*.csv"))
    assert len(files) == 1 and files[0].suffix == ".csv" and len(files[0].stem) == 64


def test_reimport_heals_a_missing_or_truncated_original(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    fid = put(store, csv_copy)
    d = tmp_path / "ev" / "kk" / "larkhall"
    blob = next((d / "files").iterdir())
    blob.write_bytes(blob.read_bytes()[:10])  # interrupted write
    assert put(store, csv_copy) == fid and store.open_file("kk", "larkhall", fid) == csv_copy.read_bytes()
    # An index entry from before bytes were kept has no blob: reimport stores it.
    index = json.loads((d / "index.json").read_text("utf-8"))
    for e in index.values():
        del e["blob"]
    (d / "index.json").write_text(json.dumps(index), "utf-8")
    shutil.rmtree(d / "files")
    assert put(store, csv_copy) == fid and store.open_file("kk", "larkhall", fid) == csv_copy.read_bytes()


def test_interrupted_index_write_keeps_the_old_index(tmp_path, csv_copy, monkeypatch):
    store = FileEvidenceStore(tmp_path / "ev")
    fid = put(store, csv_copy)
    other = tmp_path / "in" / "other.csv"
    other.write_bytes(csv_copy.read_bytes() + b"\r\n")

    real = type(other).replace

    def crash(self, target):
        if type(other)(target).name == "index.json":
            raise OSError("power cut")
        return real(self, target)
    monkeypatch.setattr(type(other), "replace", crash)
    with pytest.raises(OSError):
        put(store, other)
    monkeypatch.undo()
    assert store.open_file("kk", "larkhall", fid) == csv_copy.read_bytes()


def test_open_file_is_firm_scoped_and_refuses_traversal(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    fid = put(store, csv_copy, firm="firm-a")
    with pytest.raises(KeyError):
        store.open_file("firm-b", "larkhall", fid)
    if isinstance(store, FileEvidenceStore):
        # firm-a's index and bytes planted in firm-b's folder still don't open: no firm-b row names the file.
        shutil.copytree(tmp_path / "ev" / "firm-a", tmp_path / "ev" / "firm-b")
        with pytest.raises(KeyError):
            store.open_file("firm-b", "larkhall", fid)
    for bad in ("../firm-a/larkhall/files/x", "f-../../etc", ""):
        with pytest.raises(ValueError):
            store.open_file("firm-a", "larkhall", bad)
    with pytest.raises(ValueError):
        store.open_file("..", "larkhall", fid)


def test_reread_supersedes_the_unread_file_row(tmp_path, make):
    store, p = make(tmp_path / "ev"), tmp_path / "receipt.txt"
    p.write_text("receipt", "utf-8")
    fid = store.put_file("kk", "larkhall", p, "file", lambda _p: [({"status": "received"}, 1, "receipt.txt")])
    store.reread("kk", "larkhall", fid, "document", [({"pence": 4_324_00}, "page 1", "BCI-5549")])
    rows = store.rows("kk", "larkhall")
    assert [(r.kind, r.fields, r.locator) for r in rows] == [
        ("file", {"status": "superseded"}, 1), ("document", {"pence": 432_400}, "page 1")]
    with pytest.raises(KeyError):
        store.reread("other", "larkhall", fid, "document", [])


def test_a_new_parser_version_reparses_the_same_bytes(tmp_path, make):  # #348: a corrected bank mapping
    store, p, other = make(tmp_path / "ev"), tmp_path / "s.csv", tmp_path / "o.csv"
    p.write_text("Date,Amount\n", "utf-8")
    other.write_text("other", "utf-8")
    keep = store.put_file("kk", "larkhall", other, "transaction", lambda _p: [({"n": 0}, 1, "other")])
    put = lambda v, n: store.put_file("kk", "larkhall", p, "transaction", lambda _p: [({"n": n}, 2, "row")],
                                      logical_path="bank/s.csv", parser_version=v)
    seen = lambda: [(r.file_id, r.fields["n"]) for r in store.rows("kk", "larkhall")]
    fid = put(None, 1)
    assert put("map:a", 2) == fid and seen() == [(keep, 0), (fid, 2)]  # unversioned rows: parsed once more
    assert put("map:a", 3) == fid and seen() == [(keep, 0), (fid, 2)]  # same version: kept
    assert put(None, 4) == fid and seen() == [(keep, 0), (fid, 2)]  # no version given: kept
    assert put("map:b", 5) == fid and seen() == [(keep, 0), (fid, 5)]  # mapping changed: replaced, not added
    assert make(tmp_path / "ev").rows("kk", "larkhall") == store.rows("kk", "larkhall")  # reopened


def test_a_sqlite_store_from_before_348_gains_the_version_column(tmp_path):
    import sqlite3
    from contextlib import closing
    with closing(sqlite3.connect(tmp_path / "old.db")) as c:  # the files table as #339 created it
        c.execute("CREATE TABLE files (firm_id TEXT, client_id TEXT, digest TEXT, file_id TEXT NOT NULL, name TEXT,"
                  " kind TEXT, blob TEXT NOT NULL, PRIMARY KEY (firm_id, client_id, digest))")
    p = tmp_path / "s.csv"
    p.write_text("x", "utf-8")
    store = SqliteEvidenceStore(tmp_path / "old.db")
    store.put_file("kk", "larkhall", p, "transaction", lambda _p: [({"n": 1}, 1, "x")], parser_version="map:a")
    assert [r.fields for r in store.rows("kk", "larkhall")] == [{"n": 1}]


def _import_many(adapter, root, tag):
    store = ADAPTERS[adapter](root)
    for i in range(20):
        p = Path(root).parent / f"{tag}-{i}.txt"
        p.write_text(f"{tag} {i}", "utf-8")
        store.put_file("kk", "larkhall", p, "file", lambda _p: [({"n": 1}, 1, _p.name)])


@pytest.mark.parametrize("adapter", ADAPTERS)
def test_two_processes_import_into_one_client_without_losing_entries(tmp_path, adapter):
    ctx = multiprocessing.get_context("spawn")
    procs = [ctx.Process(target=_import_many, args=(adapter, str(tmp_path / "ev"), t)) for t in ("a", "b")]
    for p in procs:
        p.start()
    for p in procs:
        p.join(60)
        assert p.exitcode == 0
    rows = ADAPTERS[adapter](tmp_path / "ev").rows("kk", "larkhall")
    assert len(rows) == 40 and len({r.file_id for r in rows}) == 40
    assert not list((tmp_path / "ev").rglob("*.part"))


def _crash_holding_lock(root):
    FileEvidenceStore(root).lock("kk", "larkhall").__enter__()
    os._exit(1)  # no release: the OS must drop the lock with the process


def test_lock_left_by_a_crashed_writer_does_not_block(tmp_path, csv_copy):
    p = multiprocessing.get_context("spawn").Process(target=_crash_holding_lock, args=(str(tmp_path / "ev"),))
    p.start()
    p.join(60)
    assert p.exitcode == 1 and (tmp_path / "ev" / "kk" / "larkhall" / ".lock").exists()
    assert put(FileEvidenceStore(tmp_path / "ev"), csv_copy)


def test_unwritable_store_raises_instead_of_waiting(tmp_path, csv_copy, monkeypatch):
    def denied(*a, **k):
        raise PermissionError(errno.EACCES, "read-only store")
    monkeypatch.setattr(os, "open", denied)
    with pytest.raises(PermissionError):
        put(FileEvidenceStore(tmp_path / "ev"), csv_copy)


def test_fresh_lock_makes_a_second_writer_wait(tmp_path, csv_copy, make):
    store = make(tmp_path / "ev")
    out = []
    with store.lock("kk", "larkhall"):
        t = threading.Thread(target=lambda: out.append(put(make(tmp_path / "ev"), csv_copy)))
        t.start()
        time.sleep(0.3)
        assert t.is_alive() and out == []
    t.join(10)
    assert len(out) == 1 and store.rows("kk", "larkhall")


def test_rows_skip_a_half_appended_last_line_and_the_next_append_drops_it(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    put(store, csv_copy)
    n = len(store.rows("kk", "larkhall"))
    f = tmp_path / "ev" / "kk" / "larkhall" / "rows.jsonl"
    with f.open("ab") as fh:
        fh.write('{"firm_id": "kk", "excerpt": "café'.encode()[:-1])  # cut mid-character, no newline
    assert len(store.rows("kk", "larkhall")) == n
    other = csv_copy.with_name("other.csv")
    other.write_bytes(csv_copy.read_bytes() + b"\n")
    put(store, other)
    assert len(store.rows("kk", "larkhall")) == 2 * n
    assert f.read_bytes().endswith(b"\n")


def test_retry_after_an_interrupted_import_keeps_each_row_once(tmp_path, csv_copy, monkeypatch):
    other = csv_copy.with_name("other.csv")
    other.write_bytes(csv_copy.read_bytes() + b"\n")
    scratch = FileEvidenceStore(tmp_path / "scratch")
    put(scratch, other)
    batch = (tmp_path / "scratch" / "kk" / "larkhall" / "rows.jsonl").read_bytes().split(b"\n")
    store = FileEvidenceStore(tmp_path / "ev")
    put(store, csv_copy)
    n = len(store.rows("kk", "larkhall"))
    with (tmp_path / "ev" / "kk" / "larkhall" / "rows.jsonl").open("ab") as fh:
        fh.write(batch[0] + b"\n" + batch[1][:30])  # one whole row of `other`, then a cut one, no index entry
    events, fsync, save = [], os.fsync, FileEvidenceStore._save_index
    monkeypatch.setattr(os, "fsync", lambda fd: events.append("sync") or fsync(fd))
    monkeypatch.setattr(FileEvidenceStore, "_save_index", staticmethod(lambda d, i: events.append("index") or save(d, i)))
    put(store, other)
    rows = store.rows("kk", "larkhall")
    assert len(rows) == 2 * n and len({(r.content_hash, r.locator) for r in rows}) == 2 * n
    assert events.index("sync") < events.index("index")  # rewritten rows are durable before the index names them


@pytest.mark.skipif(os.name == "nt", reason="POSIX mode bits; Windows relies on inherited ACLs")
def test_new_store_is_owner_only(tmp_path, csv_copy, make):
    old = os.umask(0o022)
    try:
        put(make(tmp_path / "ev"), csv_copy)
    finally:
        os.umask(old)
    for p in [tmp_path / "ev", *(tmp_path / "ev").rglob("*")]:
        assert p.stat().st_mode & 0o077 == 0, p


def test_a_manifest_reparse_keeps_intake_rows_of_the_same_bytes(tmp_path, make):  # #450, both orders
    from engine.intake import intake, match_pending
    read = {"ok": True, "pence": 1200, "supplier": "Screwfix", "date": "2026-11-02"}
    line = {"date": "2026-11-02", "pence": 1200, "payee": "SCREWFIX"}
    for client, intake_first in (("up", True), ("mf", False)):
        store, p = make(tmp_path / "ev"), tmp_path / f"{client}.pdf"
        p.write_bytes(b"receipt " + client.encode())
        manifest = lambda v: store.put_file("kk", client, p, "document", lambda _p: [({"doc_type": "invoice"}, 1, "x")],
                                            logical_path="docs/r.pdf", parser_version=v)
        if not intake_first:
            manifest("pdf:a")
        got = intake(store, "kk", client, channel="upload", file_bytes=p.read_bytes(), filename="r.pdf", read=read)
        manifest("pdf:b")
        kinds = sorted(r.fields.get("status", "manifest") for r in store.rows("kk", client, "document"))
        if intake_first:  # intake's checked row survives the re-parse and still matches its bank line
            assert got["status"] == "read" and kinds == ["manifest", "read"]
            proposals = match_pending(store, "kk", client, [line])["proposals"]
            assert [m["document"]["file_id"] for m in proposals] == [got["file_id"]]
        else:  # manifest stored it first: intake reports it imported, the manifest's rows stay its own
            assert got["status"] == "imported" and kinds == ["manifest"]


@pytest.mark.parametrize("replace", [False, True])
def test_retiring_or_replacing_the_manifest_path_keeps_intakes_receipt(tmp_path, make, replace):  # #471
    from engine.intake import intake, match_pending
    read = {"ok": True, "pence": 1200, "supplier": "Screwfix", "date": "2026-11-02"}
    store, p, other = make(tmp_path / "ev"), tmp_path / "r.pdf", tmp_path / "r2.pdf"
    p.write_bytes(b"receipt"), other.write_bytes(b"revised")
    got = intake(store, "kk", "c", channel="upload", file_bytes=p.read_bytes(), filename="r.pdf", read=read)
    store.retire("kk", "c", ["docs/r.pdf"])  # the manifest lists it, as engine run records before importing
    for f in (p, other) if replace else (p,):
        store.put_file("kk", "c", f, "document", lambda _p: [({"doc_type": "invoice"}, 1, "x")],
                       logical_path="docs/r.pdf", parser_version="pdf:a")
    store.retire("kk", "c", ["docs/r.pdf"] if replace else [])
    mine = [r for r in store.rows("kk", "c", "document") if r.file_id == got["file_id"]]
    assert [r.fields.get("status") for r in mine] == ["read"]  # the manifest's reading is gone, intake's stays
    proposals = match_pending(store, "kk", "c", [{"date": "2026-11-02", "pence": 1200, "payee": "SCREWFIX"}])["proposals"]
    assert [m["document"]["file_id"] for m in proposals] == [got["file_id"]]


def test_parsed_rows_are_replaced_whatever_their_columns(tmp_path, make):  # #450: a sheet may map a `channel` column
    store, p = make(tmp_path / "ev"), tmp_path / "s.xlsx"
    p.write_bytes(b"sheet")
    shape = {"channel": "upload", "status": "read", "filename": "s.xlsx"}  # intake's, as before doc_type (#450)
    for kind in ("transaction", "document"):
        put = lambda v, n: store.put_file("kk", kind, p, kind, lambda _p: [({**shape, "n": n}, 1, "r")], parser_version=v)
        put(None, 0)  # a legacy unversioned row of the same shape
        put("map:a", 1), put("map:b", 2)
        assert [r.fields["n"] for r in store.rows("kk", kind)] == ([2] if kind == "transaction" else [0, 2])
        assert make(tmp_path / "ev").rows("kk", kind) == store.rows("kk", kind)  # reopened
