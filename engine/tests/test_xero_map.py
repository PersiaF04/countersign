"""Xero JSON to evidence rows (#342). Fixtures are synthetic, hand-recorded from Xero's documented API shapes."""
import json
from pathlib import Path

import pytest

from engine.connectors.xero_map import (XeroMappingError, bank_rows, document_rows, merge_pages, parse_xero_bank,
                                        parse_xero_documents, payee_bank, xero_datetime)
from engine.evidence import FileEvidenceStore

FX = Path(__file__).parent / "fixtures" / "xero"


def load(name):
    return json.loads((FX / name).read_text("utf-8"))


def txns():
    return merge_pages([load("bank_transactions_p1.json"), load("bank_transactions_p2.json")],
                       "BankTransactions", "BankTransactionID")


def test_xero_date_formats():
    assert xero_datetime("/Date(1793664000000+0000)/").date().isoformat() == "2026-11-03"
    assert xero_datetime("/Date(1795857302000)/").isoformat() == "2026-11-28T09:15:02+00:00"
    assert xero_datetime("2026-11-03T00:00:00").date().isoformat() == "2026-11-03"


def test_pages_merge_one_record_per_id_newest_wins():
    merged = txns()
    assert [t["BankTransactionID"][-1] for t in merged] == ["1", "2", "3", "4"]
    assert merged[1]["IsReconciled"] is True  # page 2 holds a newer copy of the SPEND
    flipped = merge_pages([load(f"bank_transactions_p{n}.json") for n in (2, 1)], "BankTransactions", "BankTransactionID")
    assert flipped[0]["IsReconciled"] is True  # order of pages does not matter


def test_bank_lines_in_signed_pence_with_sources():
    rows = bank_rows(txns())
    assert len(rows) == 3  # the DELETED one is not evidence
    (recv, rloc, rexc), (spend, _, _), (transfer, _, _) = rows
    assert recv["pence"] == 221_720 and recv["date"] == "2026-11-03" and recv["payee"] == "Holloway Bakehouse Ltd"
    assert spend["pence"] == -41_205 and transfer["pence"] == -100_000 and transfer["payee"] == ""
    assert rloc == recv["source"]["id"] == "0b6e1d1a-1111-4a11-8111-000000000001" and "2217.20" in rexc
    assert recv["source"] == {"system": "xero", "id": rloc, "updated": "2026-11-28T09:15:02Z",
                              "url": "https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=" + rloc}
    assert spend["key"] == "0b6e1d1a-1111-4a11-8111-000000000002@2026-12-02T08:01:45Z"


def test_bills_and_invoices_with_payee_bank():
    bill, sale = [f for f, _, _ in document_rows(load("invoices.json")["Invoices"], load("contacts.json")["Contacts"])]
    assert bill["doc_type"] == "bill" and bill["supplier"] == "Ardmore Timber Supplies" and bill["number"] == "ATS-7781"
    assert (bill["date"], bill["due"], bill["pence"], bill["due_pence"]) == ("2026-11-03", "2026-11-20", 41_205, 41_205)
    assert bill["payee_bank"] == {"sort_code": "20-41-07", "account": "63019284"}
    assert bill["source"]["url"] == "https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=" + bill["source"]["id"]
    assert sale["doc_type"] == "invoice" and sale["customer"] == "Holloway Bakehouse Ltd" and sale["payee_bank"] is None
    assert sale["source"]["url"].startswith("https://go.xero.com/AccountsReceivable/") and sale["due_pence"] == 0
    assert payee_bank({"BatchPayments": {"BankAccountNumber": "20410763019284"}}) == {"sort_code": "20-41-07", "account": "63019284"}
    assert payee_bank({"BankAccountDetails": "IBAN somewhere"}) == {"raw": "IBAN somewhere"}
    assert payee_bank({"BankAccountDetails": "DE89370400440532013000"}) == {"raw": "DE89370400440532013000"}
    assert payee_bank({"BankAccountDetails": ""}) is None and payee_bank(None) is None


def test_other_currency_is_rejected_clearly():
    usd = {**load("bank_transactions_p1.json")["BankTransactions"][0], "CurrencyCode": "USD"}
    with pytest.raises(XeroMappingError, match="in USD; only GBP"):
        bank_rows([usd])
    with pytest.raises(XeroMappingError, match="in EUR"):
        document_rows([{**load("invoices.json")["Invoices"][0], "CurrencyCode": "EUR"}])


def test_snapshot_into_store_is_idempotent(tmp_path):
    snap = tmp_path / "bank-transactions.json"
    snap.write_text(json.dumps({"BankTransactions": txns()}), encoding="utf-8")
    store = FileEvidenceStore(tmp_path / "store")
    first = store.put_file("firm", "client", snap, "transaction", parse_xero_bank)
    assert store.put_file("firm", "client", snap, "transaction", parse_xero_bank) == first
    rows = store.rows("firm", "client", "transaction")  # a re-sync of the same snapshot adds no rows
    assert len(rows) == 3 and rows[0].locator == rows[0].fields["source"]["id"]
    docs = tmp_path / "invoices.json"
    docs.write_text(json.dumps({**load("invoices.json"), **load("contacts.json")}), encoding="utf-8")
    assert len(parse_xero_documents(docs)) == 2
