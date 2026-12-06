"""Payment-run check (#341): known answer on a run built from the Larkhall evidence, and a clean run."""
from datetime import date

import pytest

from engine.paths import sample_firm_root
from engine.payment_run import check_run, pack_inputs, read_run

RUNS = sample_firm_root() / "clients" / "larkhall" / "payment-runs"
BANK = [f"clients/larkhall/bank/2026-{m}.csv" for m in ("09", "10", "11")]
TODAY = date(2026, 12, 7)


@pytest.fixture(scope="module")
def inputs():
    return pack_inputs(BANK)


def checked(inputs, lines):
    return check_run(lines, *inputs, TODAY)


def test_bluebell_bci_5549_holds_citing_the_bank_change_email(inputs):
    out = checked(inputs, read_run(RUNS / "2026-12-07.csv"))
    blue = out[0]
    assert (blue["invoice"], blue["pence"], blue["status"]) == ("BCI-5549", 432400, "hold")
    assert [r["code"] for r in blue["reasons"]] == ["bank_details_differ", "bank_change_request"]
    assert blue["reasons"][1]["sources"][0]["file"] == "clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml"
    assert [o["status"] for o in out[1:]] == ["pass"] * 3
    assert all(r["sources"] for o in out for r in o["reasons"])


def test_bacs_file_reads_the_same_run(inputs):
    csv_run, bacs = read_run(RUNS / "2026-12-07.csv"), read_run(RUNS / "2026-12-07.std18.txt")
    assert [(l["account"], l["pence"], l["reference"]) for l in bacs] == \
           [(l["account"], l["pence"], l["reference"]) for l in csv_run]
    assert [o["status"] for o in checked(inputs, bacs)] == ["hold", "pass", "pass", "pass"]
    assert bacs[0]["source"] == {"file": "2026-12-07.std18.txt", "line": 3, "excerpt": bacs[0]["source"]["excerpt"]}


def test_clean_run_all_pass(inputs):
    assert [o["status"] for o in checked(inputs, read_run(RUNS / "2026-12-14-clean.csv"))] == ["pass"] * 4


def line(payee, acct, pence, ref):
    return {"payee": payee, "key": payee.split()[0].lower(), "account": acct, "pence": pence, "reference": ref,
            "invoice": ref, "source": {"file": "run.csv", "row": 2}}


def test_check_reasons(inputs):
    out = checked(inputs, [
        line("Acme Widgets", "11-22-33 12345678", 1000, "A-1"),               # never paid, no details on file
        line("Brewline Equipment", "12-35-13 81002378", 480000, "BE-9999"),  # 4,800 > 3x median 303
        line("Northfold Labels", "12-35-12 81002367", 33000, "NF-8892"),     # paid 27 Nov
        line("Pressmark Packaging", "12-35-11 81002356", 50400, "PM-1"),
        line("Pressmark Packaging", "12-35-11 81002356", 50400, "PM-1"),     # repeats the line above
    ])
    assert [(o["status"], [r["code"] for r in o["reasons"]]) for o in out] == [
        ("check", ["first_time_payee", "no_details_on_file"]), ("check", ["amount_unusual"]),
        ("check", ["duplicate"]), ("pass", ["matches_history"]), ("check", ["duplicate"])]
    assert out[2]["reasons"][0]["sources"][1]["file"] == "clients/larkhall/bank/2026-11.csv"


def test_catch_without_invoice_holds_and_later_payments_are_not_history(tmp_path):
    src = {"file": "x", "row": 2}
    hist = {"acme": {"accounts": {"11-22-33 12345678": [src]},
                     "paid": [{"date": "2026-12-20", "pence": -1000, "payee": "ACME A-1", "source": src}]}}
    catch = {"id": "bank_change.acme", "supplier": "acme", "invoice": None, "title": "Acme asks", "sources": [src]}
    out = check_run([line("Acme Ltd", "11-22-33 12345678", 1000, "A-1")], hist, [catch], TODAY)
    assert [r["code"] for r in out[0]["reasons"]] == ["bank_change_request", "first_time_payee"]
    (tmp_path / "run.csv").write_text("payee,sort_code,account,amount\nAcme,11-22-33,12345678,\n")
    (tmp_path / "bad.txt").write_text("not a standard 18 record\n")
    for f, where in (("run.csv", "row 2"), ("bad.txt", "line 1")):  # blank amount; unreadable BACS record
        with pytest.raises(ValueError, match=where):
            read_run(tmp_path / f)
