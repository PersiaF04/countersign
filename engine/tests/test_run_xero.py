"""`engine run` on a `source: xero` client reads the synced rows as it reads CSV and PDF evidence (#405): no network."""
import json
from datetime import date
from pathlib import Path

import pytest

from engine import run as run_mod
from engine.connectors.xero_map import XERO_ROOT, merge_pages, parse_xero_bank, parse_xero_documents
from engine.evidence import FileEvidenceStore
from engine.paths import sample_firm_root
from engine.run import load_manifest, main, run

FX = Path(__file__).parent / "fixtures" / "xero"
OPENING = 500_000
SENDER = "Ardmore Timber Supplies <accounts@ardmore-timber.example>"
ASK = "Our bank details have changed. Please pay ATS-7781 to Sort Code: 40-11-22 Account Number: 87654321.\n"
VAT = {"registered": False, "as_of": "2026-11", "name": "Holloway", "threshold": 250_000}  # £2,217.20 is amber
CHECKS = [{"check": "vat_threshold", "params": VAT}, {"check": "missing_receipts"}, {"check": "bank_change"}]
BANK_CSV = """Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance
03/11/2026,FPI,Holloway Bakehouse Ltd,,2217.20,7217.20
05/11/2026,FPO,Ardmore Timber Supplies,412.05,,6805.15
10/11/2026,TFR,SPEND-TRANSFER,1000.00,,5805.15
"""
# What bank_csv, an invoice and bill_pdf (plus the bill's date) give for the same money as the Xero fixtures.
DOCS = [{"date": "2026-11-03", "pence": 221_720, "customer": "Holloway Bakehouse Ltd"},
        {"id": "ATS-7781", "supplier": "Ardmore Timber Supplies", "date": "2026-11-03", "due": "2026-11-20",
         "payable_pence": 41_205, "sort_code": "20-41-07", "account": "63019284", "domain": None, "phone": None}]


def page(name):
    return json.loads((FX / name).read_text("utf-8"))


def client(tmp_path, name, manifest, files):
    d = tmp_path / name / "clients" / name
    d.mkdir(parents=True)
    for rel, text in files.items():
        (tmp_path / name / rel).write_text(text, "utf-8")
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": name, "firmId": "f1", "name": name, **manifest}))
    return d


def xero_client(tmp_path, checks, evidence=None, opening=OPENING, store=None):
    """A client whose Xero sync stored the fixtures' bank lines, bills, invoices and contacts under <store>/.xero."""
    store, snaps = store or FileEvidenceStore(tmp_path / "store" / XERO_ROOT), tmp_path / "snap"
    snaps.mkdir()
    bank = {"BankTransactions": merge_pages([page("bank_transactions_p1.json"), page("bank_transactions_p2.json")],
                                            "BankTransactions", "BankTransactionID")}
    docs = {"Invoices": page("invoices.json")["Invoices"], "Contacts": page("contacts.json")["Contacts"]}
    for name, snap, kind, parse in (("bank-transactions", bank, "transaction", parse_xero_bank),
                                    ("invoices", docs, "document", parse_xero_documents)):
        (f := snaps / f"{name}.json").write_text(json.dumps(snap), "utf-8")
        store.put_file("f1", "x", f, kind, parse, logical_path=f"xero/{name}.json")
    ask = [{"kind": "message", "path": "2026-11-18_ask.txt", "parser": "message", "options": {"sender": SENDER}}]
    return client(tmp_path, "x", {"source": "xero", "xero": {"openingBalancePence": opening},
                                  "evidence": ask if evidence is None else evidence, "checks": checks}, {"2026-11-18_ask.txt": ASK})


def unsourced(x):
    if isinstance(x, list):
        return [unsourced(v) for v in x]
    return {k: unsourced(v) for k, v in x.items() if k not in ("source", "sources")} if isinstance(x, dict) else x


def test_xero_client_gets_the_same_catches_as_a_csv_client(tmp_path, monkeypatch):
    monkeypatch.setitem(run_mod.PARSERS, "fields", lambda p: [(f, i, "") for i, f in enumerate(json.loads(Path(p).read_text()))])
    csv = client(tmp_path, "c", {"checks": CHECKS, "evidence": [
        {"kind": "transaction", "path": "bank.csv", "parser": "bank_csv"},
        {"kind": "document", "path": "docs.json", "parser": "fields"},
        {"kind": "message", "path": "2026-11-18_ask.txt", "parser": "message", "options": {"sender": SENDER}}]},
        {"bank.csv": BANK_CSV, "docs.json": json.dumps(DOCS), "2026-11-18_ask.txt": ASK})
    want = run(csv, store_dir=tmp_path / "csv-store")
    got = run(xero_client(tmp_path, CHECKS), store_dir=tmp_path / "store")
    assert [c["id"] for r in got.values() for c in r["catches"]] == \
        ["vat.approaching", "receipts.missing", "bank_change.Ardmore Timber Supplies"]
    assert unsourced({k: {**v, "client": ""} for k, v in got.items()}) == unsourced({k: {**v, "client": ""} for k, v in want.items()})
    assert got["bank_change"]["catches"][0]["sources"][1]["file_id"]  # the bill's Xero row backs the hold


def test_bills_never_count_as_turnover(tmp_path):
    vat = run(xero_client(tmp_path, [{"check": "vat_threshold", "params": {**VAT, "threshold": 230_000}}]),
              store_dir=tmp_path / "store")["vat_threshold"]["catches"][0]
    assert (vat["id"], vat["pence"]) == ("vat.approaching", 221_720)  # the £412.05 bill would take it over


def test_cash_forecast_runs_on_xero_bank_lines(tmp_path):
    lark = load_manifest(sample_firm_root() / "clients" / "larkhall")
    deal = [e for e in lark["evidence"] if e["kind"] != "transaction"]
    d = xero_client(tmp_path, lark["checks"][:1], evidence=deal)
    res = run(d, store_dir=tmp_path / "store", root=sample_firm_root())["cash_forecast"]
    assert res["close"]["pence"] == OPENING + 221_720 - 41_205 - 100_000 and res["close"]["date"] == "2026-11-10"
    assert res["low_with_deal"]["pence"] < res["low_without_deal"]["pence"]


def test_cash_forecast_without_an_opening_balance_says_what_to_set(tmp_path):
    lark = load_manifest(sample_firm_root() / "clients" / "larkhall")
    d = xero_client(tmp_path, lark["checks"][:1], [e for e in lark["evidence"] if e["kind"] != "transaction"], None)
    with pytest.raises(ValueError, match="openingBalancePence"):
        run(d, store_dir=tmp_path / "store", root=sample_firm_root())
    with pytest.raises(ValueError, match="no synced rows"):  # e.g. the nightly watch's fresh store
        run(d, store_dir=tmp_path / "empty", root=sample_firm_root())


def test_payment_run_takes_payee_history_from_xero_bills_and_bank_lines(tmp_path):
    from engine.payment_run import report
    d = xero_client(tmp_path, [], evidence=[])  # no bank-change email: history alone decides
    (f := tmp_path / "run.csv").write_text("payee,sort_code,account,amount,reference\n"
                                           "Ardmore Timber Supplies,20-41-07,63019284,412.05,ATS-7790\n"
                                           "Ardmore Timber Supplies,40-11-22,87654321,412.05,ATS-7791\n", "utf-8")
    lines = report(d, f, date(2026, 12, 7), tmp_path / "store")["lines"]
    assert [ln["status"] for ln in lines] == ["pass", "hold"]
    assert lines[1]["reasons"][0]["code"] == "bank_details_differ" and "20-41-07 63019284" in lines[1]["reasons"][0]["text"]
    assert {s["system"] for s in lines[0]["reasons"][0]["sources"]} == {"xero"}  # the bill and the payment it matches
    # #488: the manifest's email asking ATS-7781 (a synced bill) to go to new details holds every Ardmore line
    (ask := tmp_path / "ask").mkdir()
    (ln, _) = report(xero_client(ask, []), f, date(2026, 12, 7), ask / "store")["lines"]
    email, bill = ln["reasons"][0]["sources"]
    assert ln["status"] == "hold" and email["file"] == "2026-11-18_ask.txt"
    assert bill["system"] == "xero" and bill["id"] == bill["row"] and bill["excerpt"].startswith("bill ATS-7781 ")  # its own record


def test_nightly_watch_reads_a_xero_client_from_its_store(tmp_path, monkeypatch):
    """#429: on a temp store the Xero client fails on purpose; given the synced --store it runs and raises its catches."""
    monkeypatch.delenv("COUNTERSIGN_DB", raising=False)
    clients, out = xero_client(tmp_path, CHECKS).parent, tmp_path / "out"
    night = ["watch", "--clients", str(clients), "--state", str(tmp_path / "s.json"), "--out", str(out), "--today", "2026-12-06"]
    main(night)
    assert "holds no synced rows" in json.loads((out / "watch_failures.json").read_text("utf-8"))[0]["error"]
    main([*night, "--store", str(tmp_path / "store")])
    assert json.loads((out / "watch_failures.json").read_text("utf-8")) == []
    got = json.loads((out / "new_catches.json").read_text("utf-8"))
    assert sorted(c["key"] for c in got) == \
        ["x:bank_change.Ardmore Timber Supplies", "x:receipts.missing", "x:vat.approaching"]



def test_nightly_watch_on_countersign_db_reads_xero_rows_synced_beside_it(tmp_path, monkeypatch):
    """#429, #444: with COUNTERSIGN_DB set, no --store is needed: run, watch and the sync share <db>.xero."""
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    clients, out = xero_client(tmp_path, CHECKS, store=run_mod.xero_store()).parent, tmp_path / "out"
    main(["watch", "--clients", str(clients), "--state", str(tmp_path / "s.json"), "--out", str(out), "--today", "2026-12-06"])
    assert json.loads((out / "watch_failures.json").read_text("utf-8")) == []
    assert len(json.loads((out / "new_catches.json").read_text("utf-8"))) == 3


def test_a_payment_in_a_bank_csv_and_the_xero_sync_is_one_line(tmp_path):  # #473
    csv = [{"kind": "transaction", "path": "bank.csv", "parser": "bank_csv"}]
    d = xero_client(tmp_path, [{"check": "missing_receipts"}], evidence=csv)
    (tmp_path / "x" / "bank.csv").write_text(BANK_CSV, "utf-8")
    both = run(d, store_dir=tmp_path / "store")["missing_receipts"]
    (tmp_path / "y").mkdir()
    only = run(xero_client(tmp_path / "y", [{"check": "missing_receipts"}]), store_dir=tmp_path / "y" / "store")
    assert [(m["date"], m["pence"]) for m in both["missing"]] == \
        [(m["date"], m["pence"]) for m in only["missing_receipts"]["missing"]]
    [moved] = both["missing"]  # the £1,000 transfer: in both, missing once
    assert moved["pence"] == 100_000 and moved["source"]["row"] == 4  # the CSV row, also citing the Xero row
    synced = only["missing_receipts"]["missing"][0]["source"]
    assert [s["file_id"] for s in moved["sources"]] == [moved["source"]["file_id"], synced["file_id"]]
    assert both["catches"][0]["sources"] == moved["sources"]


def _rows(fields: list[dict], xero: bool) -> list:
    from engine.evidence import Row
    tag = {"source": {"system": "xero"}} if xero else {}
    return [Row("f1", "x", "transaction", {"date": "2026-11-05", "pence": -10_000, **f, **tag}, "f-x" if xero else "f-c",
                "h", i, "") for i, f in enumerate(fields)]


@pytest.mark.parametrize("flip", [False, True])
def test_only_a_sure_twin_is_merged(flip):  # #473 review: no partial names; references pair first; one source stays
    csv = [{"payee": "London Direct Cleaning"}, {"payee": "Acme Supplies INV-100"}, {"payee": "INV-200"},
           {"payee": "CARD PAYMENT 12345"}, {"payee": "Tesco"}, {"payee": "Tesco"}]
    synced = [{"payee": "London Direct Catering"}, {"payee": "Acme Supplies", "reference": "INV-200"},
              {"payee": "Acme Supplies", "reference": "INV-100"}, {"payee": "Ardmore Timber", "reference": "12345"}]
    led = run_mod._ledger(_rows(csv, False) + _rows(synced[::-1] if flip else synced, True))
    assert sorted(ln["payee"] for ln in led) == sorted(["London Direct Cleaning", "London Direct Catering", "Tesco", "Tesco",
                                                        "Acme Supplies INV-100", "INV-200 / Acme Supplies",
                                                        "CARD PAYMENT 12345 / Ardmore Timber"])
    assert [len(ln.get("sources", [])) for ln in led[1:4]] == [2, 2, 2]
    moves = _rows([{"payee": "TRANSFER"}, {"payee": "SPEND-TRANSFER"}], False) + \
        _rows([{"payee": "", "type": "SPEND-TRANSFER"}], True)  # a raw synced transfer: no contact, no reference
    assert [len(ln.get("sources", [])) for ln in run_mod._ledger(moves)] == [0, 2]


def test_catches_from_xero_rows_carry_the_xero_url(tmp_path):  # #429: <store>/.xero file ids are not web links
    run(xero_client(tmp_path, CHECKS), out=tmp_path / "out", store_dir=tmp_path / "store")
    srcs = [s for c in json.loads((tmp_path / "out" / "x" / "catches.json").read_text("utf-8")) for s in c["sources"]]
    synced = [s for s in srcs if s.get("system") == "xero"]
    assert synced and all(s["url"].startswith("https://go.xero.com/") and s["file"] == f"xero/{s['id']}" and s["file_id"]
                       for s in synced)
    assert any("system" not in s for s in srcs)  # the emailed ask is the manifest's, not Xero's
