import json
import shutil

import pytest

from engine.bank import read_bank
from engine.paths import PACK
from engine.evidence import FileEvidenceStore, parse_bank_csv

BANK = "clients/larkhall/bank/2026-11.csv"


@pytest.fixture
def csv_copy(tmp_path):
    dst = tmp_path / "in" / "bank.csv"
    dst.parent.mkdir()
    shutil.copyfile(PACK / BANK, dst)
    return dst


def put(store, path, firm="kk"):
    return store.put_file(firm, "larkhall", path, "transaction", parse_bank_csv)


def test_same_hash_is_a_no_op(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    a = put(store, csv_copy)
    n = len(store.rows("kk", "larkhall"))
    assert put(store, csv_copy) == a
    assert len(store.rows("kk", "larkhall")) == n


def test_changed_file_gets_new_id(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    a = put(store, csv_copy)
    csv_copy.write_bytes(csv_copy.read_bytes() + b"\r\n")
    b = put(store, csv_copy)
    assert a != b
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {a, b}


def test_firms_never_see_each_others_rows(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    put(store, csv_copy, firm="firm-a")
    assert store.rows("firm-b", "larkhall") == []
    # Rows stamped firm-a but planted in firm-b's folder are still filtered out at the port.
    planted = tmp_path / "ev" / "firm-b" / "larkhall"
    planted.mkdir(parents=True)
    shutil.copyfile(tmp_path / "ev" / "firm-a" / "larkhall" / "rows.jsonl", planted / "rows.jsonl")
    assert store.rows("firm-b", "larkhall") == []
    with pytest.raises(ValueError):
        store.rows("../firm-a", "larkhall")


def test_bank_rows_match_bank_loader(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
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


def test_rebuild_gives_identical_rows(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    put(store, csv_copy)
    before = store.rows("kk", "larkhall")
    shutil.rmtree(tmp_path / "ev")
    put(store, csv_copy)
    assert store.rows("kk", "larkhall") == before


def test_original_bytes_round_trip_once_per_hash(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    fid = put(store, csv_copy)
    put(store, csv_copy)
    assert store.open_file("kk", "larkhall", fid) == csv_copy.read_bytes()
    files = list((tmp_path / "ev" / "kk" / "larkhall" / "files").iterdir())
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


def test_open_file_is_firm_scoped_and_refuses_traversal(tmp_path, csv_copy):
    store = FileEvidenceStore(tmp_path / "ev")
    fid = put(store, csv_copy, firm="firm-a")
    with pytest.raises(KeyError):
        store.open_file("firm-b", "larkhall", fid)
    # firm-a's index and bytes planted in firm-b's folder still don't open: no firm-b row names the file.
    shutil.copytree(tmp_path / "ev" / "firm-a", tmp_path / "ev" / "firm-b")
    with pytest.raises(KeyError):
        store.open_file("firm-b", "larkhall", fid)
    for bad in ("../firm-a/larkhall/files/x", "f-../../etc", ""):
        with pytest.raises(ValueError):
            store.open_file("firm-a", "larkhall", bad)
    with pytest.raises(ValueError):
        store.open_file("..", "larkhall", fid)
