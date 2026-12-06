"""Nightly watch (#215): only catches the last run had not seen are listed."""
import json
from datetime import date
from pathlib import Path

from engine.run import main
from engine.watch import watch

TODAY = date(2026, 12, 6)


def _client(root, msgs):
    """A pack with one client whose assistant calls each amount client income: one catch per message."""
    (root / "pack").mkdir(exist_ok=True)
    for i, (day, pounds) in enumerate(msgs):
        (root / "pack" / f"{i}-AUDIO-{day}.txt").write_text(f"The £{pounds}.00 was a payment for a client job.", "utf-8")
    d = root / "clients" / "ada"
    d.mkdir(parents=True, exist_ok=True)
    ev = [{"kind": "message", "path": f"{i}-AUDIO-{day}.txt", "parser": "message", "options": {"sender": "assistant"}}
          for i, (day, _) in enumerate(msgs)]
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada", "evidence": ev,
                                               "checks": [{"check": "assistant_contradiction", "params": {"name": "Ada"}}]}), "utf-8")


def _watch(tmp, today=TODAY):
    return watch(tmp / "clients", tmp / "state.json", tmp / "out", today, pack=tmp / "pack")


def test_first_run_lists_everything_then_nothing(tmp_path):
    _client(tmp_path, [("2026-11-02", 500), ("2026-11-09", 700)])
    first = _watch(tmp_path)
    assert [c["id"] for c in first] == ["assistant.contradicts:2026-11-09:70000", "assistant.contradicts:2026-11-02:50000"]
    assert {k: first[0][k] for k in ("gbp", "client", "clientName", "url", "firstSeen")} == {
        "gbp": "£700.00", "client": "ada", "clientName": "Ada", "url": "https://TEST_HOST/cases/ada", "firstSeen": "2026-12-06"}
    assert json.loads((tmp_path / "out" / "new_catches.json").read_text("utf-8")) == first
    assert _watch(tmp_path, date(2026, 12, 7)) == []
    state = json.loads((tmp_path / "state.json").read_text("utf-8"))
    assert state["seen"]["ada:assistant.contradicts:2026-11-02:50000"] == "2026-12-06"  # first-seen kept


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


def test_cli_over_sample_clients(tmp_path, capsys):
    clients = Path(__file__).resolve().parents[2] / "samples" / "keane-keith" / "clients"
    main(["watch", "--clients", str(clients), "--state", str(tmp_path / "s.json"), "--out", str(tmp_path), "--today", "2026-12-06"])
    got = json.loads((tmp_path / "new_catches.json").read_text("utf-8"))
    assert got[0]["id"] == "vat.threshold" and got[0]["client"] == "jordan-lee" and got[0]["gbp"] == "£91,300.00"
    assert "new:" in capsys.readouterr().out
