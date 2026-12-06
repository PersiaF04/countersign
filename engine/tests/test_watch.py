"""Nightly watch (#215, #312): only catches the reviewer has not been told about (new, changed or unacked) are listed."""
import json
from datetime import date
from pathlib import Path

from engine.run import main
from engine.watch import watch, watch_ack

TODAY = date(2026, 12, 6)


def _client(root, msgs):
    """A pack with one client whose assistant calls each amount client income: one catch per message."""
    (root / "pack").mkdir(exist_ok=True)
    for i, (day, pounds) in enumerate(msgs):
        (root / "pack" / f"{i}-AUDIO-{day}.txt").write_text(f"The £{pounds}.00 was a payment for a client job.", "utf-8")
    d = root / "clients" / "ada"
    d.mkdir(parents=True, exist_ok=True)
    ev = [{"kind": "message", "path": f"pack/{i}-AUDIO-{day}.txt", "parser": "message", "options": {"sender": "assistant"}}
          for i, (day, _) in enumerate(msgs)]
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada", "evidence": ev,
                                               "checks": [{"check": "assistant_contradiction", "params": {"name": "Ada"}}]}), "utf-8")


def _watch(tmp, today=TODAY, ack=True):
    """One night: run the watch and, like n8n after every Telegram send succeeds, ack what it raised."""
    got = watch(tmp / "clients", tmp / "state.json", tmp / "out", today)
    if ack and got:
        assert watch_ack(tmp / "state.json", got[0]["batch"], [c["key"] for c in got], today) == [c["key"] for c in got]
    return got


def test_first_run_lists_everything_then_nothing(tmp_path):
    _client(tmp_path, [("2026-11-02", 500), ("2026-11-09", 700)])
    first = _watch(tmp_path)
    assert [c["id"] for c in first] == ["assistant.contradicts:2026-11-09:70000", "assistant.contradicts:2026-11-02:50000"]
    assert {k: first[0][k] for k in ("gbp", "client", "clientName", "url", "firstSeen", "key", "note")} == {
        "gbp": "£700.00", "client": "ada", "clientName": "Ada", "url": "https://TEST_HOST/client/ada", "firstSeen": "2026-12-06",
        "key": "ada:assistant.contradicts:2026-11-09:70000", "note": None}
    assert json.loads((tmp_path / "out" / "new_catches.json").read_text("utf-8")) == first
    assert _watch(tmp_path, date(2026, 12, 7)) == []
    state = json.loads((tmp_path / "state.json").read_text("utf-8"))
    assert state["catches"]["ada:assistant.contradicts:2026-11-02:50000"]["firstSeen"] == "2026-12-06"  # first-seen kept


def test_new_evidence_row_lists_only_its_catch(tmp_path):
    _client(tmp_path, [("2026-11-02", 500)])
    _watch(tmp_path)
    _client(tmp_path, [("2026-11-02", 500), ("2026-11-20", 900)])
    assert [c["id"] for c in _watch(tmp_path)] == ["assistant.contradicts:2026-11-20:90000"]


def test_catch_that_disappears_and_returns_is_new(tmp_path):
    _client(tmp_path, [("2026-11-02", 500)])
    _watch(tmp_path)
    _client(tmp_path, [])
    assert _watch(tmp_path) == []
    _client(tmp_path, [("2026-11-02", 500)])
    assert [c["id"] for c in _watch(tmp_path)] == ["assistant.contradicts:2026-11-02:50000"]


def test_changed_catch_is_raised_again_once(tmp_path):
    _client(tmp_path, [("2026-11-02", 500)])
    _watch(tmp_path)
    (tmp_path / "pack" / "0-AUDIO-2026-11-02.txt").write_text("The £500.00 was a payment for a client job, she said.", "utf-8")
    again = _watch(tmp_path, date(2026, 12, 7))
    assert [(c["id"], c["note"], c["firstSeen"]) for c in again] == [
        ("assistant.contradicts:2026-11-02:50000", "changed since 2026-12-06", "2026-12-06")]
    assert _watch(tmp_path, date(2026, 12, 8)) == []


def test_unacked_catch_is_sent_again_labelled_and_acked_one_is_not(tmp_path):
    _client(tmp_path, [("2026-11-02", 500), ("2026-11-09", 700)])
    first = _watch(tmp_path, ack=False)
    watch_ack(tmp_path / "state.json", first[0]["batch"], [first[0]["key"]], TODAY)  # only the first was delivered
    again = _watch(tmp_path, date(2026, 12, 7))
    assert [(c["key"], c["note"]) for c in again] == [(first[1]["key"], "not delivered 2026-12-06")]
    assert again[0]["batch"].startswith("2026-12-07-") and again[0]["raised"] == "2026-12-07"
    assert _watch(tmp_path, date(2026, 12, 8)) == []


def test_ack_for_unknown_batch_is_a_warning_and_changes_nothing(tmp_path, capsys):
    _client(tmp_path, [("2026-11-02", 500)])
    first = _watch(tmp_path, ack=False)
    before = (tmp_path / "state.json").read_text("utf-8")
    main(["watch-ack", "--state", str(tmp_path / "state.json"), "--batch", "2026-01-01-nope", "--ids", first[0]["key"]])
    assert "warning: no pending catches in batch '2026-01-01-nope'" in capsys.readouterr().err
    assert (tmp_path / "state.json").read_text("utf-8") == before
    ack = tmp_path / "ack.json"
    ack.write_text(json.dumps({"batch": first[0]["batch"], "ids": [first[0]["key"]]}), "utf-8")
    main(["watch-ack", "--state", str(tmp_path / "state.json"), "--ack", str(ack)])
    assert "1 delivered" in capsys.readouterr().out and _watch(tmp_path, date(2026, 12, 7)) == []


def test_one_failed_client_does_not_stop_the_others(tmp_path, capsys):
    _client(tmp_path, [("2026-11-02", 500)])
    good = (tmp_path / "clients" / "ada" / "client.json").read_text("utf-8")
    no_name = {k: v for k, v in json.loads(good).items() if k != "name"} | {"id": "aa"}  # runs, then fails on its name
    for name, m in (("bad", {"schemaVersion": 1, "id": "bad", "name": "Bad", "evidence": [], "checks": [{"check": "nope"}]}),
                    ("aa", no_name)):  # "aa" sorts before the healthy client
        (tmp_path / "clients" / name).mkdir()
        (tmp_path / "clients" / name / "client.json").write_text(json.dumps(m), "utf-8")
    got = _watch(tmp_path)
    assert [c["key"] for c in got] == ["ada:assistant.contradicts:2026-11-02:50000"]
    failed = json.loads((tmp_path / "out" / "watch_failures.json").read_text("utf-8"))
    assert [f["client"] for f in failed] == ["aa", "bad"] and failed[0]["error"] == "KeyError: 'name'"
    assert "watch skipped client 'bad'" in capsys.readouterr().err
    (tmp_path / "clients" / "ada" / "client.json").write_text(json.dumps({**json.loads(good), "id": None}), "utf-8")
    assert _watch(tmp_path, date(2026, 12, 7)) == []  # ada breaks for a night (null id): kept under its folder
    assert [f["client"] for f in json.loads((tmp_path / "out" / "watch_failures.json").read_text("utf-8"))] == ["aa", "ada", "bad"]
    (tmp_path / "clients" / "ada" / "client.json").write_text(good, "utf-8")
    assert _watch(tmp_path, date(2026, 12, 8)) == []  # its delivered catch was kept, so it is not raised again


def test_cli_over_sample_clients(tmp_path, capsys):
    clients = Path(__file__).resolve().parents[2] / "samples" / "keane-keith" / "clients"
    main(["watch", "--clients", str(clients), "--state", str(tmp_path / "s.json"), "--out", str(tmp_path), "--today", "2026-12-06"])
    got = json.loads((tmp_path / "new_catches.json").read_text("utf-8"))
    assert got[0]["kind"] == "deposit.unprotected" and got[0]["client"] == "carter"  # overdue since 31 Oct, so first
    vat = next(c for c in got if c["id"] == "vat.threshold")
    assert vat["client"] == "jordan-lee" and vat["gbp"] == "£91,300.00"
    assert "new:" in capsys.readouterr().out


def test_watch_publishes_a_real_firms_output_and_case_manifest(tmp_path, monkeypatch):  # #531
    from engine import run as run_mod
    from engine.evidence import FileEvidenceStore
    from engine.tests.test_run_receipts_chase import client
    monkeypatch.setattr(run_mod, "evidence_store", lambda _: FileEvidenceStore(tmp_path / "store"))
    d, out = client(tmp_path, "03/11/2026,DEB,OFFICE WORLD,42.50,,957.50\n", monkeypatch), tmp_path / "out"
    reviewer = {"id": "bo-receipts-chase", "firmId": "t", "file": "../receipts-bo.json", "kind": "receipts-chase"}
    (out / "cases").mkdir(parents=True)
    (out / "cases" / "index.json").write_text(json.dumps({"schemaVersion": 1, "cases": [reviewer]}), "utf-8")
    watch(d.parent, tmp_path / "state.json", out, TODAY)
    cases = json.loads((out / "cases" / "index.json").read_text("utf-8"))["cases"]
    assert cases == [reviewer, {"id": "ada-receipts-chase", "firmId": "t", "file": "../missing-receipts-ada.json",
                                "kind": "receipts-chase"}]
    assert json.loads((out / "missing-receipts-ada.json").read_text("utf-8"))["missing"] == ["£42.50"]
    assert [c["id"] for c in json.loads((out / "ada" / "catches.json").read_text("utf-8"))] == ["receipts.missing"]
    assert not list(out.rglob("*.tmp"))
    (tmp_path / "firm" / "pack" / "bank.csv").write_text(  # the receipt-less payment is gone: so are the chase and its case
        "Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance\n", "utf-8")
    watch(d.parent, tmp_path / "state.json", out, date(2026, 12, 7))
    assert json.loads((out / "cases" / "index.json").read_text("utf-8"))["cases"] == [reviewer]
    assert not (out / "missing-receipts-ada.json").exists()


def test_publish_removes_only_what_it_published_and_refuses_a_shared_folder_id(tmp_path):  # #531, Devin on #544
    import pytest
    from engine.watch import publish
    run_out, out = tmp_path / "run", tmp_path / "out"
    (run_out / "ada").mkdir(parents=True)
    (run_out / "ada" / "catches.json").write_text("[]", "utf-8")
    (run_out / "ada" / "old_check.json").write_text("{}", "utf-8")
    (out / "ada").mkdir(parents=True)
    (out / "ada" / "payment_run.json").write_text("{}", "utf-8")  # engine payments' report, not the watch's
    publish(run_out, out, {"id": "ada"})
    (run_out / "ada" / "old_check.json").unlink()  # the check left the manifest
    publish(run_out, out, {"id": "ada"})
    assert sorted(f.name for f in (out / "ada").glob("*.json") if not f.name.startswith(".")) == ["catches.json", "payment_run.json"]
    with pytest.raises(ValueError, match="shared output folder"):
        publish(run_out, out, {"id": "cases"})


def test_a_client_that_fails_keeps_its_last_published_output(tmp_path, monkeypatch):  # Devin on #544
    import engine.watch as w
    calls = []
    monkeypatch.setattr(w, "publish", lambda *a: calls.append(a))
    monkeypatch.setattr(w, "load_manifest", lambda d: {"id": "ada"})  # no name: the client is invalid
    monkeypatch.setattr(w, "run", lambda d, out, *a, **k: ((out / "ada").mkdir(parents=True),
                                                          (out / "ada" / "catches.json").write_text("[]", "utf-8")))
    (tmp_path / "clients" / "ada").mkdir(parents=True)
    (tmp_path / "clients" / "ada" / "client.json").write_text("{}", "utf-8")
    w.watch(tmp_path / "clients", tmp_path / "state.json", tmp_path / "out")
    assert calls == []
