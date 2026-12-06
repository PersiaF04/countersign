"""#358: a path dropped from the client's manifest stops answering reads; its rows stay for audit and sources."""
import json
import shutil

from engine.evidence import FileEvidenceStore, parse_bank_csv
from engine.paths import PACK, sample_firm_root
from engine.run import load_manifest, run

BANK = "clients/larkhall/bank/2026-11.csv"


def _store(tmp_path, make):
    store, a, b = make(tmp_path / "ev"), tmp_path / "a.csv", tmp_path / "b.csv"
    a.write_bytes((PACK / BANK).read_bytes())
    b.write_bytes(a.read_bytes() + b"\r\n")
    def put_at(p, at): return store.put_file("kk", "larkhall", p, "transaction", parse_bank_csv, logical_path=at)
    return store, put_at, a, b


def _index(store):
    """The file adapter's index by file id; None for other adapters, whose layout is their own."""
    if not isinstance(store, FileEvidenceStore):
        return None
    return {e["file_id"]: e for e in json.loads((store.root / "kk" / "larkhall" / "index.json").read_text("utf-8")).values()}


def test_retired_path_drops_out_of_reads_but_keeps_its_history(tmp_path, make):
    store, put_at, a, b = _store(tmp_path, make)
    fa, fb, fx = put_at(a, "pack/a.csv"), put_at(b, "pack/b.csv"), put_at(a, "xero/bank.json")
    assert fx == fa
    assert store.retire("kk", "larkhall", ["pack/a.csv"]) == ["pack/b.csv"]  # first run: folders the manifest uses
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {fa}
    assert {r.file_id for r in store.rows("kk", "larkhall", history=True)} == {fa, fb}
    assert store.open_file("kk", "larkhall", fb) == b.read_bytes()  # a figure citing it still opens
    assert not _index(store) or (_index(store)[fb]["paths"], _index(store)[fb]["superseded_by"]) == ([], {"pack/b.csv": None})
    assert store.retire("kk", "larkhall", []) == ["pack/a.csv"]  # the last path in its folder goes too
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {fa}
    assert not _index(store) or _index(store)[fa]["paths"] == ["xero/bank.json"]
    assert store.retire("kk", "larkhall", []) == []


def test_only_paths_a_manifest_listed_are_retired(tmp_path, make):
    store, put_at, a, b = _store(tmp_path, make)
    fa, fb = put_at(a, "data/rent.csv"), put_at(b, "xero/bank.json")
    assert store.retire("kk", "larkhall", ["data/rent.csv"]) == []
    assert store.retire("kk", "larkhall", []) == ["data/rent.csv"]
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {fb}


def test_path_back_in_the_manifest_answers_again(tmp_path, make):
    store, put_at, a, b = _store(tmp_path, make)
    fa, fb = put_at(a, "pack/a.csv"), put_at(b, "pack/b.csv")
    store.retire("kk", "larkhall", ["pack/a.csv"])
    assert put_at(b, "pack/b.csv") == fb
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {fa, fb}
    assert not _index(store) or "superseded_by" not in _index(store)[fb]


def test_run_retires_evidence_removed_from_the_manifest(tmp_path):
    firm, m = tmp_path / "firm", load_manifest(sample_firm_root() / "clients" / "larkhall")
    for ev in m["evidence"]:
        (firm / ev["path"]).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(sample_firm_root() / ev["path"], firm / ev["path"])
    client = firm / "clients" / "larkhall"
    client.mkdir(parents=True)
    (client / "client.json").write_text(json.dumps(m), "utf-8")
    store = FileEvidenceStore(tmp_path / "store")
    run(client, store_dir=store.root, root=firm)
    dropped = "pack/clients/larkhall/bills/e-invoices/BCI-5549.xml"
    index = json.loads((store.root / m["firmId"] / m["id"] / "index.json").read_text("utf-8"))
    gone = {e["file_id"] for e in index.values() if dropped in e["paths"]}
    assert len(gone) == 1 and gone <= {r.file_id for r in store.rows(m["firmId"], m["id"])}
    m["evidence"] = [ev for ev in m["evidence"] if ev["path"] != dropped]
    (client / "client.json").write_text(json.dumps(m), "utf-8")
    run(client, store_dir=store.root, root=firm)
    assert not gone & {r.file_id for r in store.rows(m["firmId"], m["id"])}
    assert gone <= {r.file_id for r in store.rows(m["firmId"], m["id"], history=True)}


def test_path_added_by_a_failed_run_is_retired_once_dropped(tmp_path, make):
    store, put_at, a, b = _store(tmp_path, make)
    store.retire("kk", "larkhall", ["pack/a.csv"])
    store.retire("kk", "larkhall", ["pack/a.csv", "pack/b.csv"])  # run() retires first, then imports, then fails
    fb = put_at(b, "pack/b.csv")
    assert store.retire("kk", "larkhall", ["pack/a.csv"]) == ["pack/b.csv"]
    assert fb not in {r.file_id for r in store.rows("kk", "larkhall")}


def test_retire_is_firm_scoped(tmp_path, make):
    store, put_at, a, b = _store(tmp_path, make)
    fa = put_at(a, "pack/a.csv")
    assert store.retire("other", "larkhall", ["pack/x.csv"]) == []
    assert {r.file_id for r in store.rows("kk", "larkhall")} == {fa}
