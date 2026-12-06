"""#550: a manifest's `./pack/...` and `pack//...` paths are cited as the pack file they read, in payment and receipt
citations alike."""
import json
from datetime import date

from engine import run as run_mod
from engine.payment_run import report

BANK = "Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance\n"


def test_payment_report_cites_odd_spellings_as_the_pack_file(tmp_path):
    firm = tmp_path / "firm"
    (firm / "pack" / "bank").mkdir(parents=True)
    (firm / "pack" / "bank" / "oct.csv").write_text(BANK + "03/10/2026,DEB,ACME,10.00,,990.00\n", "utf-8")
    (firm / "pack" / "bank" / "nov.csv").write_text(BANK + "03/11/2026,DEB,ACME,10.00,,980.00\n", "utf-8")
    d = firm / "clients" / "ada"
    d.mkdir(parents=True)
    ev = [{"kind": "transaction", "path": p, "parser": "bank_csv"} for p in ("./pack/bank/oct.csv", "pack//bank/nov.csv")]
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "ada", "firmId": "t", "name": "Ada",
                                               "evidence": ev, "checks": []}), "utf-8")
    (d / "run.csv").write_text("payee,amount,reference\nACME,100.00,R1\n", "utf-8")
    (line,) = report(d, d / "run.csv", date(2026, 12, 7), tmp_path / "store")["lines"]
    (unusual,) = [r for r in line["reasons"] if r["code"] == "amount_unusual"]
    assert [(s["file"], s.get("root")) for s in unusual["sources"][1:]] == [("bank/oct.csv", None), ("bank/nov.csv", None)]


def test_receipt_chase_cites_odd_spellings_as_the_pack_file():
    lines = [{"date": "2026-11-03", "pence": 4250, "payee": "OW", "source": {"file_id": f, "row": 2, "excerpt": "OW"}}
             for f in ("a", "b")]
    doc = run_mod.receipts_chase({"id": "ada", "name": "Ada"}, lines, {"a": "./pack/bank/nov.csv", "b": "pack//bank/nov.csv"},
                                 date(2026, 12, 6))
    assert [i["amount"]["sources"] for i in doc["items"]] == [[{"file": "bank/nov.csv", "row": 2, "excerpt": "OW"}]] * 2
