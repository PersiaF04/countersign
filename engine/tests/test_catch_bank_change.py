from engine.catches.bank_change import bank_change

SRC = {"file": "email/x.eml", "message_id": "<x>"}
INV = {"pence": 432_400, "due": "2026-12-09", "sources": [{"file": "bills/BCI-5549.xml", "line": 40}]}
PAYEES = {"bluebell": {"name": "bluebell", "domains": ["bluebellcoffee.test"], "accounts": ["12-35-10 81002345"],
                       "phone": "020 7946 0320", "invoices": {"BCI-5549": INV}}}
USUAL = "Bluebell Accounts <accounts@bluebellcoffee.test>"


def msg(text, sender=USUAL):
    return {"from": sender, "date": "2026-11-20", "text": text, "source": SRC}


def test_new_sort_code_from_lookalike_domain_holds_the_invoice():
    (a,) = bank_change([msg("Updated bank details for BCI-5549. Sort Code: 12-39-99\nAccount Number: 99887766",
                            "Bluebell <accounts@bluebell-coffee.test>")], PAYEES)
    assert (a["severity"], a["invoice"], a["pence"], a["new_account"]) == ("red", "BCI-5549", 432_400, "12-39-99 99887766")
    assert "never one in the email" in a["rule"]["name"] and a["sources"] == [SRC] + INV["sources"]


def test_iban_alone_is_enough_to_flag_a_bank_details_change():  # mirrors n8n/lib/triage.test.mjs
    (a,) = bank_change([msg("Remittance\nSend to GB33 BUKB 2020 1555 5555 55", "Bluebell <pay@bluebel1.test>")], PAYEES)
    assert a["severity"] == "red" and a["new_account"] == "GB33BUKB20201555555555"


def test_first_message_from_a_known_domain_with_new_details_is_red_and_a_repeat_is_amber():
    m = msg("Please pay BCI-5549 to Sort Code 11-22-33 Account 12345678")
    assert [a["severity"] for a in bank_change([m, m], PAYEES)] == ["red", "amber"]


def test_wording_without_an_account_is_amber_even_with_no_payees():
    (a,) = bank_change([msg("Our bank details have changed, we will send them by post.")], PAYEES)
    (b,) = bank_change([msg("We have changed our bank details", "x@y.example")], {})
    assert (a["severity"], b["severity"], a["new_account"], a["pence"], b["supplier"]) == ("amber", "amber", None, None, None)


def test_details_on_record_or_negated_wording_raise_nothing():
    msgs = [msg("Reminder: our bank details have not changed. Sort Code: 12-35-10 Account Number: 81002345 for BCI-5549"),
            msg("There are no changes to our bank details this year."),
            msg("Bluebell news: we close for the bank holiday on 28 December; new single origins in January.")]
    assert bank_change(msgs, PAYEES) == []


def test_a_reply_citing_an_older_invoice_holds_the_latest_due():
    payees = {"bluebell": {**PAYEES["bluebell"], "invoices": {"BCI-5512": {**INV, "due": "2026-11-09"}, "BCI-5549": INV}}}
    (a,) = bank_change([msg("Re: BCI-5512\nPay BCI-5549 to GB33 BUKB 2020 1555 5555 55", "x@bluebel1.test")], payees)
    assert a["invoice"] == "BCI-5549"
