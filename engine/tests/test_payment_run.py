"""Payment-run check (#341): known answer on a run built from the Larkhall evidence, and a clean run."""
from datetime import date

import pytest

from engine.paths import PACK, sample_firm_root
from engine.payment_run import check_run, manifest_inputs, pack_inputs, read_run
from engine.suppliers import read_bills

RUNS = sample_firm_root() / "clients" / "larkhall" / "payment-runs"
BANK = [f"clients/larkhall/bank/2026-{m}.csv" for m in ("09", "10", "11")]
TODAY = date(2026, 12, 7)


@pytest.fixture(scope="module")
def checked():
    bills = read_bills([p.relative_to(PACK).as_posix() for p in (PACK / "clients/larkhall/bills").glob("*.pdf")])
    hist, catches = pack_inputs(BANK, bills=bills, catches=manifest_inputs(RUNS.parent)[1])
    return lambda lines: check_run(lines, hist, catches, TODAY)


def test_bluebell_bci_5549_holds_citing_the_bank_change_email_and_a_clean_run_passes(checked):
    out = checked(read_run(RUNS / "2026-12-07.csv"))
    blue = out[0]
    assert (blue["invoice"], blue["pence"], blue["status"]) == ("BCI-5549", 432400, "hold")
    assert [r["code"] for r in blue["reasons"]] == ["bank_details_differ", "bank_change_request"]
    assert blue["reasons"][1]["sources"][0]["file"] == "clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml"
    assert [o["status"] for o in out[1:]] == ["pass"] * 3 and all(r["sources"] for o in out for r in o["reasons"])
    assert [o["status"] for o in checked(read_run(RUNS / "2026-12-14-clean.csv"))] == ["pass"] * 4


def test_bacs_file_reads_the_same_run(checked):
    bacs, fields = read_run(RUNS / "2026-12-07.std18.txt"), lambda run: [(l["account"], l["pence"], l["reference"]) for l in run]
    assert fields(bacs) == fields(read_run(RUNS / "2026-12-07.csv")) and bacs[0]["source"]["line"] == 3
    assert [o["status"] for o in checked(bacs)] == ["hold", "pass", "pass", "pass"]


def line(payee, acct, pence, ref):
    return {"payee": payee, "key": payee.split()[0].lower(), "account": acct, "pence": pence, "reference": ref,
            "invoice": ref, "source": {"file": "run.csv", "row": 2}}


def test_check_reasons(checked):
    out = checked([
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


def test_catch_without_invoice_holds_same_day_payment_repeats_later_ones_ignored(tmp_path):
    src = {"file": "x", "row": 2}
    paid = [{"date": d, "pence": p, "payee": "ACME A-1", "source": src} for d, p in
            (("2026-12-07", -1000), ("2026-12-20", -1), ("2026-12-21", -1))]  # later ones would make 1000 unusual
    hist = {"acme": {"accounts": {"11-22-33 12345678": [src]}, "paid": paid}}
    catch = {"id": "bank_change.acme", "supplier": "acme", "invoice": None, "title": "Acme asks", "sources": [src]}
    out = check_run([line("Acme Ltd", "11-22-33 12345678", 1000, "A-1")], hist, [catch], TODAY)
    assert [r["code"] for r in out[0]["reasons"]] == ["bank_change_request", "duplicate"]
    anon = {**catch, "id": "bank_change.someone@x.example", "supplier": None}  # #488: names no payee, holds no "Bank ..."
    assert check_run([line("Bank Rent Ltd", "11-22-33 12345678", 1000, "R-1")], hist, [anon], TODAY)[0]["status"] != "hold"
    (tmp_path / "run.csv").write_text("payee,sort_code,account,amount\nAcme,11-22-33,12345678,\n")
    (tmp_path / "bad.txt").write_text("not a standard 18 record\n")
    (tmp_path / "bare.csv").write_text("Acme,11-22-33,12345678,10.00\n")  # #486: its one payment is no header
    (tmp_path / "wide.csv").write_text("payee,amount\nAcme,10.00\nAcme,10.00,A-1\n")
    for f, where in (("run.csv", "row 2"), ("bad.txt", "line 1"), ("bare.csv", "bare.csv: line 1 is not a header"),
                     ("wide.csv", "wide.csv: row 3 has more fields")):  # blank amount; unreadable BACS record
        with pytest.raises(ValueError, match=where):
            read_run(tmp_path / f)
