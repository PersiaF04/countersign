"""IBANs as payee details (#429): normalised, mod-97 checked, a GB IBAN compared by its sort code and account."""
from datetime import date

from engine.catches.bank_change import account_key, accounts_in, bank_change, normal_iban, same_account
from engine.connectors.xero_map import for_checks
from engine.evidence import Row
from engine.payment_run import _line, check_run
from engine.suppliers import known_payees

GB = "GB82 WEST 1234 5698 7654 32"  # sort code 12-34-56, account 98765432
DE = "DE89370400440532013000"


def test_an_iban_is_normalised_and_checked():
    assert normal_iban(" gb82west12345698765432 ") == "GB82WEST12345698765432"
    assert normal_iban("GB83 WEST 1234 5698 7654 32") is None  # fails mod-97
    assert normal_iban("IBAN somewhere") is None
    assert normal_iban("GB43WES712345698765432") is None  # passes mod-97, but a GB bank id is four letters
    assert account_key(GB) == account_key("12-34-56 98765432") == account_key("123456 98765432") == "12-34-56 98765432"
    assert account_key(DE.lower()) == DE
    assert same_account("de89 3704 0044 0532 0130 00", [DE]) and not same_account(GB, [DE])


def _payee(accounts):
    return {"ardmore": {"name": "ardmore", "domains": ["ardmore.example"], "accounts": accounts, "phone": None,
                        "invoices": {"ATS-1": {"pence": 100, "due": "2026-11-20", "sources": []}}}}


def _ask(details):
    return [{"from": "Ardmore <a@ardmore.example>", "date": "2026-11-18", "source": {"file": "m.eml"},
             "text": f"Our bank details have changed. Please pay ATS-1 to {details}."}]


def test_bank_change_compares_a_gb_iban_with_uk_details():
    assert bank_change(_ask("Sort Code: 12-34-56 Account Number: 98765432"), _payee([GB])) == []  # same account
    assert bank_change(_ask(GB), _payee(["12-34-56 98765432"])) == []
    [c] = bank_change(_ask("Sort Code: 40-11-22 Account Number: 87654321"), _payee([GB]))
    assert c["new_account"] == "40-11-22 87654321" and c["invoice"] == "ATS-1"
    [c] = bank_change(_ask("de89 3704 0044 0532 0130 00, not 12-34-56 98765432"), _payee([GB]))  # lowercase IBAN
    assert c["new_account"] == DE
    [c] = bank_change(_ask("be68 5390 0754 7034\nDE89 3704 0044 0532 0130 00"), _payee(["BE68539007547034"]))
    assert c["new_account"] == DE  # the first candidate's greedy match does not swallow the next IBAN's start
    assert accounts_in("GB82 WEST 1234 5698 7654 3İ") == []  # a lookalike letter is rejected, not an error


def test_the_payment_run_holds_only_a_different_account():
    hist = {"ardmore": {"accounts": {GB.replace(" ", ""): [{"file": "bill"}]}, "paid": []}}
    run = [_line("Ardmore", acct, 100, "ATS-1", "", {"file": "run.csv", "row": n})
           for n, acct in enumerate(["12-34-56 98765432", DE], start=2)]
    same, other = check_run(run, hist, [], date(2026, 11, 20))
    codes = lambda o: [r["code"] for r in o["reasons"]]
    assert "bank_details_differ" not in codes(same) and other["status"] == "hold" and "bank_details_differ" in codes(other)


def test_a_xero_bill_with_an_iban_names_it_as_the_payees_account():
    bill = {"doc_type": "bill", "number": "ATS-1", "source": {"id": "x1"}, "pence": 100, "due": "2026-11-20",
            "date": "2026-11-01", "supplier": "Ardmore", "payee_bank": {"raw": "gb82 west 1234 5698 7654 32"}}
    [r] = for_checks([Row("f1", "x", "document", bill, "f-1", "h", 1, "")])
    assert r.fields["iban"] == "GB82WEST12345698765432" and r.fields["account"] is None
    payees = known_payees([{**r.fields, "sources": []}])
    assert payees["Ardmore"]["accounts"] == ["GB82WEST12345698765432"]
