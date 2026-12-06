"""#332: the Larkhall manifest lists bank_change; `python -m engine run` holds BCI-5549 and leaves deal.json alone."""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

from engine.build import build
from engine.catches.rank import rank
from engine.evidence import Row
from engine.paths import sample_firm_root, tag_sources
from engine.run import bank_change, missing_receipts_check, parse_email

ROOT = Path(__file__).resolve().parents[2]
DEAL = ROOT / "web" / "public" / "data" / "deal.json"


def test_larkhall_run_holds_bci_5549_and_deal_json_is_unchanged(tmp_path):
    before = DEAL.read_bytes()
    subprocess.run([sys.executable, "-m", "engine", "run", "--client", str(sample_firm_root() / "clients" / "larkhall"),
                    "--out", str(tmp_path), "--store", str(tmp_path / "store"), "--today", "2026-12-01"],
                   cwd=ROOT, check=True, capture_output=True)
    out = tmp_path / "larkhall"
    caught = json.loads((out / "bank_change.json").read_text("utf-8"))["catches"]
    ranked = json.loads((out / "catches.json").read_text("utf-8"))
    assert ranked == rank(caught, date(2026, 12, 1))  # ranked with every other check's catches (none today)
    (a,) = [c for c in ranked if c["invoice"] == "BCI-5549"]
    assert (a["severity"], a["pence"], a["deadline"], a["new_account"]) == ("red", 432_400, "2026-12-09", "12-39-99 99887766")
    assert "£4,324.00" in a["detail"] and a["sender"] == "accounts@bluebell-coffee.test"
    assert [s["row"] for s in a["sources"]][0] == "bank-update-20261120@bluebell-coffee.test"
    assert DEAL.read_bytes() == before
    assert json.dumps(tag_sources(build()), indent=1, ensure_ascii=False).encode() == before.replace(b"\r\n", b"\n")


BILL = {"supplier": "bluebell_coffee_imports", "domain": "bluebellcoffee.test", "sort_code": "12-35-10",
        "account": "81002345", "phone": None, "due": "2026-12-09"}


def row(kind, fields, loc):
    return Row("f", "c", kind, fields, f"file-{loc}", "", loc, "")


def test_each_diverted_bill_is_its_own_catch_and_bills_count_as_receipts():
    bills = [row("document", {**BILL, "id": i, "payable_pence": p}, i) for i, p in (("BCI-1", 100), ("BCI-2", 200))]
    ask = "Pay {} to Sort Code: 12-39-99 Account Number: 99887766"
    msgs = [row("message", {"from": "x@bluebell-coffee.test", "date": None, "text": ask.format(i)}, i) for i in ("BCI-1", "BCI-2")]
    got = bank_change(bills + msgs + msgs, {})["catches"]
    assert [(c["id"], c["invoice"]) for c in got] == [("bank_change.bluebell", "BCI-1"), ("bank_change.bluebell:BCI-2", "BCI-2")]
    paid = row("transaction", {"date": "2026-12-09", "pence": -200, "payee": "BLUEBELL COFFEE IMPORT BCI-2"}, 9)
    assert missing_receipts_check(bills + [paid], {})["missing"] == []  # the bill PDF is its receipt


def test_a_forwarded_copy_resolves_to_the_original_sender_and_dedupes(tmp_path):
    mail = sample_firm_root() / "pack" / "clients" / "larkhall" / "email"
    msgs = [row("message", f, loc) for name in ("2026-11-20_1044_fwd_bluebell_bank_update", "2026-11-20_1018_bluebell_bank_update")
            for f, loc, _ in parse_email(mail / f"{name}.eml")]  # the forward first: order must not matter
    bill = row("document", {**BILL, "id": "BCI-5549", "payable_pence": 432_400}, "BCI-5549")
    (a,) = bank_change([bill] + msgs, {})["catches"]
    assert (a["invoice"], a["sender"], a["severity"]) == ("BCI-5549", "accounts@bluebell-coffee.test", "red")
    assert "maya" not in a["detail"] and [s["row"] for s in a["sources"]] == [
        "bank-update-20261120@bluebell-coffee.test", "BCI-5549", "fwd-bb-20261120@larkhallcoffee.test"]


def test_an_email_with_a_bad_date_still_parses(tmp_path):
    (tmp_path / "a.eml").write_text("From: a@b.test\nDate: not a date\nSubject: s\nMessage-ID: <m@b>\n\nhi\n", "utf-8")
    ((fields, loc, _),) = parse_email(tmp_path / "a.eml")
    assert (fields["date"], fields["from"], loc) == (None, "a@b.test", "m@b")


def test_the_clients_accounts_come_from_the_manifest_or_its_statements():  # #470
    bill = row("document", {**BILL, "id": "BCI-5549", "payable_pence": 432_400}, "BCI-5549")
    thanks = "Thanks, received payment from Sort Code: 20-00-00 Account Number: 12345678 for BCI-5549."
    rows = [bill, row("message", {"from": "accounts@bluebellcoffee.test", "date": None, "text": thanks}, "m")]
    assert bank_change(rows, {})["catches"]  # nothing says whose account it is: held
    assert bank_change(rows, {"own_accounts": ["20-00-00 12345678"]})["catches"] == []
    line = row("transaction", {"date": "2026-11-20", "pence": -100, "payee": "x", "account": "200000 12345678"}, 1)
    assert bank_change(rows + [line], {})["catches"] == []
