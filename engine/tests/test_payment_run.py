"""Payment-run check (#341): known answer on a run built from the Larkhall evidence, and a clean run."""
import json
from datetime import date

import pytest

from engine.evidence import parse_bank_json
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


def test_minified_open_banking_json_keeps_its_reference_and_a_repeat_by_it_is_a_duplicate(tmp_path):  # #381
    t = {"TransactionId": "t1", "TransactionReference": "INV-7", "CreditDebitIndicator": "Debit",
         "BookingDateTime": "2026-12-01T09:00:00", "Amount": {"Amount": "10.00"}, "TransactionInformation": "ACME LTD"}
    (tmp_path / "tx.json").write_text(json.dumps({"Data": {"Transaction": [t, {**t, "TransactionId": None}]}}))
    (f, loc, _), (_, n, _) = parse_bank_json(tmp_path / "tx.json")
    assert (f["reference"], f["pence"], loc, n) == ("INV-7", -1000, 1, 1)  # no id: the line its object starts on
    (tmp_path / "tx.json").write_text('{"Data": {"Transaction": [\n' + json.dumps(t).replace(': "t1"', ':\n"t1"')
                                      + ',\n' + json.dumps({k: v for k, v in t.items() if k != "TransactionId"}) + "]}}")
    assert [loc for _, loc, _ in parse_bank_json(tmp_path / "tx.json")] == [2, 4]  # id split over lines; no id
    src = {"file": "x", "row": 2}
    paid = [{"date": "2026-12-01", "pence": -1000, "payee": "ACME LTD", "reference": "INV-7", "source": src}]
    hist = {"acme": {"accounts": {"11-22-33 12345678": [src]}, "paid": paid}}
    out = check_run([line("Acme Ltd", "11-22-33 12345678", 1000, "INV-7")], hist, [], TODAY)
    assert "duplicate" in [r["code"] for r in out[0]["reasons"]]


def test_a_quoted_multiline_field_is_cited_at_its_first_line(tmp_path):  # #381 (from #383)
    (tmp_path / "run.csv").write_bytes(b'payee,amount,reference\r\n\r\n"Acme\r\nLtd",10.00,A-1\r\nBeta,5.00,B-2\r\n')
    a, b = read_run(tmp_path / "run.csv")
    assert (a["payee"], a["source"]["row"], a["source"]["excerpt"]) == ("Acme Ltd", 3, '"Acme\nLtd",10.00,A-1')
    assert (b["source"]["row"], b["source"]["excerpt"]) == (5, "Beta,5.00,B-2")
    (tmp_path / "sp.csv").write_text("payee,amount,reference\nAcme,10.00,ORDER  7\n")  # inner spaces are kept
    assert read_run(tmp_path / "sp.csv")[0]["reference"] == "ORDER  7"
    (tmp_path / "cr.csv").write_bytes(b'payee,amount\r"Acme\rLtd",10.00\rBeta,5.00\r')  # CR-only line endings
    a, b = read_run(tmp_path / "cr.csv")
    assert (a["payee"], a["source"]["row"], b["source"]["row"], b["source"]["excerpt"]) == ("Acme Ltd", 2, 4, "Beta,5.00")


def test_two_suppliers_sharing_a_first_word_keep_their_own_history_and_holds():  # #513
    from engine.payment_run import payee_keys
    key = payee_keys(["oak_packaging", "oak_furniture", "bluebell_coffee"])
    assert (key("OAK PACKAGING LTD"), key("Oak Furniture"), key("OAK LTD"), key("BLUEBELL COFFEE IMPORT")) == (
        "oak_packaging", "oak_furniture", "oak_ltd", "bluebell")
    src = {"file": "x", "row": 2}
    hist = {"oak_packaging": {"accounts": {"11-22-33 12345678": [src]}, "paid": []},
            "oak_furniture": {"accounts": {"44-55-66 87654321": [src]}, "paid": []}}
    catch = {"id": "bank_change.oak", "supplier": "oak_packaging", "invoice": None, "title": "Oak Packaging asks",
             "sources": [src]}
    pack, furn = check_run([line("Oak Packaging Ltd", "11-22-33 12345678", 1000, "P-1"),
                            line("Oak Furniture", "44-55-66 87654321", 2000, "F-1")], hist, [catch], TODAY)
    assert [r["code"] for r in pack["reasons"]] == ["bank_change_request", "first_time_payee"]
    assert "bank_change_request" not in [r["code"] for r in furn["reasons"]]  # Oak Packaging's catch, not Furniture's
    assert "bank_details_differ" not in [r["code"] for r in furn["reasons"]]  # compared with its own details


def test_a_bank_change_from_one_oak_supplier_holds_only_its_own_payments_end_to_end():  # #513, Codex and Devin on #542
    from engine.catches.bank_change import bank_change
    from engine.suppliers import known_payees
    src = {"file": "x", "page": 1}
    bill = lambda sup, dom, sc, acct, inv: {"id": inv, "supplier": sup, "domain": dom, "sort_code": sc, "account": acct,  # noqa: E731
                                            "phone": None, "payable_pence": 1000, "due": "2026-12-09", "sources": [src]}
    bills = [bill("oak_packaging_ltd", "oakpackaging.test", "11-22-33", "12345678", "OP-1"),  # a PDF's file name
             bill("Oak Furniture Limited", "oakfurniture.test", "44-55-66", "87654321", "OF-1"),  # a Xero contact
             bill("Oak Packaging Services", "oakpackagingservices.test", "77-88-99", "11223344", "OPS-1")]
    payees = known_payees(bills)
    ask = lambda who, dom: {"from": f"{who} <accounts@{dom}>", "date": "2026-11-20", "source": {"file": "e.eml"},  # noqa: E731
                            "text": "Our bank details have changed. Sort Code: 12-39-99 Account Number: 99887766"}
    (catch,) = bank_change([ask("Oak Packaging Ltd", "oakpackaging.test")], payees)
    (other,) = bank_change([ask("Oak Packaging Services", "oak-packaging-services.test")], payees)
    assert other["supplier"] != catch["supplier"]  # the longer name wins, never Oak Packaging
    hist, catches = pack_inputs([], bills=bills, catches=[catch])
    pack, furn, svc, either = check_run([line("OAK PACKAGING LTD", "11-22-33 12345678", 1000, "P-1"),
                                         line("OAK FURNITURE LIMITED", "44-55-66 87654321", 1000, "F-1"),
                                         line("Oak Packaging Services", "77-88-99 11223344", 1000, "S-1"),
                                         line("Oak Packaging", "11-22-33 12345678", 1000, "P-2")], hist, catches, TODAY)
    codes = lambda o: [r["code"] for r in o["reasons"]]  # noqa: E731
    assert "bank_change_request" in codes(pack) and "bank_details_differ" not in codes(pack)
    assert "bank_change_request" not in codes(furn) + codes(svc)
    assert "bank_details_differ" not in codes(furn) + codes(svc)
    assert either["status"] != "pass"  # Ltd or Services: neither's history is borrowed, so a person checks it
    hist, _ = pack_inputs([], bills=bills[:2])  # without Services, the shorter name is Oak Packaging Ltd's
    (short,) = check_run([line("Oak Packaging", "11-22-33 12345678", 1000, "P-3")], hist, [catch], TODAY)
    assert "bank_change_request" in codes(short) and "no_details_on_file" not in codes(short)


def test_a_bacs_name_clipped_mid_word_keeps_its_history():  # Devin on #542
    from engine.payees import payee_keys
    key = payee_keys(["Oak Packaging Limited", "Oak Furniture Limited"])
    assert key("OAK PACKAGING LIMI") == key("Oak Packaging Limited") != key("Oak Furniture Limited")


def test_only_a_bacs_width_name_may_end_mid_word():  # Devin on #542
    from engine.payees import payee_keys
    key = payee_keys(["Oak Packaging Limited", "Oak Furniture Limited"])
    assert key("Oak Pack") not in (key("Oak Packaging Limited"), key("Oak Furniture Limited"))  # a CSV's own payee
    assert key("Oak Packaging") == key("Oak Packaging Limited")  # whole words still resolve


def test_a_bacs_name_cut_mid_word_is_not_a_supplier_whose_next_word_starts_the_same_way():  # #554, Devin on #542
    from engine.payees import payee_keys
    names = ["Acme Chemicals Laboratories", "Acme Chemicals - Lab Hire"]
    key = payee_keys(names)
    lab, hire = (key(n) for n in names)
    assert key("ACME CHEMICALS LAB", bacs=True) == lab != hire  # "Acme Chemicals Laboratories" cut at 18 characters
    assert key("Acme Chemicals Lab") == key("Acme Chemicals Lab Hire") == hire  # a CSV's whole words still resolve
    tie = payee_keys(["Acme Chemicals Laboratories", "Acme Chemicals Lab Equipment"])
    assert tie("ACME CHEMICALS LAB", bacs=True) not in (tie("Acme Chemicals Laboratories"), tie("Acme Chemicals Lab Equipment"))
    names = ["Acme Chemicals La Hire", "Acme Chemicals /Labs"]  # cuts differ only in punctuation (Devin on #559)
    key = payee_keys(names)
    assert [key(n[:18], bacs=True) for n in names] == [key(n) for n in names]  # the field as written tells them apart


def test_a_bacs_cut_finds_its_supplier_through_the_history_and_keeps_its_hold():  # #554, Devin on #559
    src = {"file": "x", "page": 1}
    bill = lambda sup, sc, acct: {"id": sup, "supplier": sup, "sort_code": sc, "account": acct,  # noqa: E731
                                  "payable_pence": 1000, "due": "2026-12-09", "sources": [src]}
    bacs = lambda payee, acct: {**line(payee, acct, 1000, ""), "invoice": None, "source": {"file": "r.txt", "line": 2}}  # noqa: E731
    codes = lambda o: [r["code"] for r in o["reasons"]]  # noqa: E731
    asks = lambda sup: [{"id": "bank_change.x", "supplier": sup, "invoice": None, "title": "New details", "sources": [src]}]  # noqa: E731
    hist, _ = pack_inputs([], bills=[bill("Acme Chemicals - Laboratories", "11-22-33", "12345678"),
                                     bill("Acme Chemicals Disposal", "44-55-66", "87654321")])
    (out,) = check_run([bacs("ACME CHEMICALS - L", "11-22-33 12345678")], hist, asks("Acme Chemicals - Laboratories"), TODAY)
    assert "bank_change_request" in codes(out) and "no_details_on_file" not in codes(out)  # the dash is in the cut
    hist, _ = pack_inputs([], bills=[bill("Acme Chemicals Laboratories", "11-22-33", "12345678"),
                                     bill("Acme Chemicals - Lab Hire", "44-55-66", "87654321")])
    (csv,) = check_run([line("Acme Chemicals Lab", "44-55-66 87654321", 1000, "")], hist, asks("Acme Chemicals - Lab Hire"), TODAY)
    (cut,) = check_run([bacs("ACME CHEMICALS LAB", "44-55-66 87654321")], hist, asks("Acme Chemicals - Lab Hire"), TODAY)
    assert "bank_change_request" in codes(csv) and "bank_change_request" not in codes(cut)  # CSV: Lab Hire; BACS: Labs
    assert "bank_details_differ" in codes(cut)  # compared with Laboratories' details, so held
    hist, _ = pack_inputs([], bills=[bill("acme_chemicals_laboratories", "11-22-33", "12345678"),  # a PDF's file name
                                     bill("Acme Chemicals Lab Equipment", "44-55-66", "87654321")])  # a Xero contact
    (tie,) = check_run([bacs("ACME CHEMICALS LAB", "11-22-33 12345678")], hist, [], TODAY)
    assert "bank_details_differ" not in codes(tie) and tie["status"] == "check"  # both cut to it: a person checks
