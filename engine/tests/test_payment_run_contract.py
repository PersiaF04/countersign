"""payment_run.json (#341): the committed fixture matches the engine, and the CLI writes the held-lines export."""
import csv
import json
from datetime import date

from engine.paths import ROOT, sample_firm_root
from engine.payment_run import main, report, write

CLIENT = sample_firm_root() / "clients" / "larkhall"
RUN = CLIENT / "payment-runs" / "2026-12-07.csv"
FIXTURE = ROOT / "web" / "public" / "data" / "larkhall" / "payment_run.json"


def test_committed_fixture_matches_the_engine():
    doc = report(CLIENT, RUN, date(2026, 12, 7))
    assert json.loads(FIXTURE.read_text("utf-8")) == json.loads(json.dumps(doc))
    assert doc["summary"] == {"pass": 3, "hold": 1, "check": 0, "held_pence": 432400, "held_display": "£4,324.00"}
    assert doc["lines"][0]["source"] == {"file": "clients/larkhall/payment-runs/2026-12-07.csv", "row": 2,
                                         "excerpt": doc["lines"][0]["source"]["excerpt"], "root": "firm"}


def test_cli_writes_json_and_held_csv(tmp_path, capsys):
    main(["--client", str(CLIENT), "--run", str(RUN.with_name("2026-12-07.std18.txt")), "--out", str(tmp_path),
          "--today", "2026-12-07"])
    doc = json.loads((tmp_path / "larkhall" / "payment_run.json").read_text("utf-8"))
    assert (doc["schemaVersion"], doc["run"]["format"], doc["summary"]["hold"]) == (1, "bacs_std18", 1)
    held = list(csv.DictReader((tmp_path / "larkhall" / "payment_run_held.csv").open(encoding="utf-8")))
    assert [(h["line"], h["invoice"], h["amount"]) for h in held] == [("3", "BCI-5549", "4324.00")]
    assert "1 hold (£4,324.00)" in capsys.readouterr().out


def test_clean_run_holds_nothing(tmp_path):
    main(["--client", str(CLIENT), "--run", str(CLIENT / "payment-runs" / "2026-12-14-clean.csv"),
          "--out", str(tmp_path), "--today", "2026-12-14"])
    assert (tmp_path / "larkhall" / "payment_run_held.csv").read_text("utf-8").count("\n") == 1


def test_bank_json_history_and_held_csv_quotes_formulas(tmp_path):
    run = tmp_path / "run.csv"
    run.write_text("payee,sort_code,account,amount,reference\n\nIronworks Gym,11-22-33,12345678,48.00,-A1\n")
    doc = report(CLIENT.parent / "jordan-lee", run, date(2026, 12, 7))  # paid by DD in the Open Banking JSON
    assert [r["code"] for r in doc["lines"][0]["reasons"]] == ["no_details_on_file"]
    doc["lines"][0].update(status="hold", payee="=HYPERLINK(1)")
    row = list(csv.reader(write(doc, tmp_path)[1].open(encoding="utf-8")))[1]
    assert (row[0], row[1], row[4]) == ("3", "'=HYPERLINK(1)", "'-A1")  # line 3: after a blank line


def test_another_firms_client_with_the_same_id_gets_no_sample_bills(tmp_path):
    client = tmp_path / "other-firm" / "clients" / "larkhall"
    client.mkdir(parents=True)
    ev = {"kind": "transaction", "path": "clients/larkhall/bank.csv", "parser": "bank_csv"}
    (client / "bank.csv").write_bytes((ROOT / "samples/keane-keith/pack/clients/larkhall/bank/2026-11.csv").read_bytes())
    (client / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "larkhall", "firmId": "x", "name": "L",
                                                    "evidence": [ev, ev], "checks": []}))
    doc = report(client, RUN, date(2026, 12, 7))
    assert doc["lines"][0]["status"] == "check"  # Bluebell: no bills here, so no hold from the sample firm's emails
