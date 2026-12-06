from engine.catches.bank_change import accounts_in, bank_change, iban, mark_released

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


TWO = {"bluebell": {**PAYEES["bluebell"], "invoices": {"BCI-5512": {**INV, "due": "2026-11-09"}, "BCI-5549": INV}}}


def test_a_reply_citing_an_older_invoice_holds_the_one_beside_the_new_details():
    (a,) = bank_change([msg("Re: BCI-5512\nPay BCI-5549 to GB33 BUKB 2020 1555 5555 55", "x@bluebel1.test")], TWO)
    assert a["invoice"] == "BCI-5549"


def test_an_earlier_invoice_redirected_while_a_later_one_is_cited_holds_the_earlier():
    text = "Please pay BCI-5512 to GB33 BUKB 2020 1555 5555 55 today.\n\nBCI-5549 is not due until 9 December."
    (a,) = bank_change([msg(text, "x@bluebel1.test")], TWO)
    assert (a["invoice"], a["deadline"]) == ("BCI-5512", "2026-11-09")


def test_distance_counts_the_account_number_as_well_as_the_sort_code():
    pad = " " + "x" * 20 + " "
    for between in [pad + pad, pad + "BCI-5512" + pad]:  # the other bill before, or between the two fields
        text = f"BCI-5512 queried.\n\nSort Code: 11-22-33{between}Account Number: 12345678 for BCI-5549"
        (a,) = bank_change([msg(text, "x@bluebel1.test")], TWO)
        assert a["invoice"] == "BCI-5549"


def test_wording_only_holds_the_invoice_nearest_the_change_wording():
    (a,) = bank_change([msg("Re: BCI-5512 paid, thanks.\n\nOur bank details have changed for BCI-5549.")], TWO)
    assert a["invoice"] == "BCI-5549"


def test_iban_stops_at_the_checksum_not_a_following_currency_code():  # mirrors n8n/lib/triage.test.mjs
    assert accounts_in("Pay BE68 5390 0754 7034 EUR today") == ["BE68539007547034"]
    assert accounts_in("IBAN: DE89370400440532013000 EUR 1,200") == ["DE89370400440532013000"]
    assert accounts_in("Pay GB33 BUKB 2020\n1555 5555 55") == ["GB33BUKB20201555555555"]  # wrapped
    assert iban("GB33BUKB20201555555556") is None and accounts_in("Ref AB12 CDEF GHIJ KLMN") == []


def test_sort_code_and_account_read_with_any_label_or_none():  # #375
    for text in ["Sort-code: 40-11-22 A/C No: 87654321", "sort code 401122, account 87654321",
                 "Sort Code 40 11 22, Acc No. 87654321", "From today please use: 40-11-22 / 87654321."]:
        assert accounts_in(text) == ["40-11-22 87654321"], text
    assert accounts_in("Delivered 20-03-26, order ref 1234567890") == []
    assert accounts_in("Invoice dated 30-11-26, total 120.00.") == []  # mirrors n8n/lib/triage.test.mjs (#487)
    assert accounts_in("Please pay to 40 11 22 / 87654321.") == ["40-11-22 87654321"]
    assert accounts_in("Qty\tPrice\tOrder number\n12\t34\t1234567890") == []  # one 10-digit field, not an account
    assert accounts_in("Please pay invoice 42 40-11-22 / 87654321.") == ["40-11-22 87654321"]
    for text in ("Invoice dated 30-11-26\t12\t12345678", "Invoice dated 30 11 26\t12\t12345678",
                 "Invoice 42\n2026-11-30\t12\t12345678", "Qty\tNet\tTax\tGross\tOrder\n12\t34\t56\t78\t12345678"):
        assert accounts_in(text) == [], text  # never restarts inside a date, after a lone two-digit group
    assert accounts_in("Please pay invoice BCI-5549 40-11-22 / 87654321") == ["40-11-22 87654321"]
    assert accounts_in("Delivered 20-03-26 12345678") == [] == accounts_in("Delivery date:\n20-03-26 12345678")
    for text in ["Order shipped.\nPlease use 40-11-22 / 87654321", "Invoice due\n40-11-22 / 87654321"]:
        assert accounts_in(text) == ["40-11-22 87654321"], text


def test_new_bare_details_above_a_quoted_labelled_pair_on_record_still_alert():  # #375 review
    text = "Please pay BCI-5549 to 40-11-22 / 87654321.\n\n> Sort Code: 12-35-10\n> Account Number: 81002345"
    (a,) = bank_change([msg(text, "Bluebell <accounts@bluebell-coffee.test>")], PAYEES)
    assert (a["severity"], a["new_account"], a["invoice"]) == ("red", "40-11-22 87654321", "BCI-5549")


def test_quoted_history_is_never_new_details():  # #375 review: a reply quoting old mail holds nothing
    for quote in ["> Use 40-11-22 / 87654321", "> Our bank details have changed: 12-35-10 / 81002345"]:
        assert bank_change([msg(f"Thanks, paid BCI-5549.\n\n{quote}")], PAYEES) == [], quote
    on_file = "\n\n> Sort Code: 12-35-10\n> Account Number: 81002345"  # the new part is what is judged
    (a,) = bank_change([msg("Our bank details have changed; new ones follow by post." + on_file)], PAYEES)
    (b,) = bank_change([msg("Pay BCI-5549 to 12-35-10 / 81002345 no more: use 40-11-22 / 87654321." + on_file,
                            "Bluebell <a@bluebell-coffee.test>")], PAYEES)
    assert (a["severity"], a["invoice"], b["new_account"]) == ("amber", None, "40-11-22 87654321")
    inline = "> When was it delivered?\n20-03-26\n> What was the order number?\n12345678"
    assert bank_change([msg(inline)], PAYEES) == []  # answers under separate quoted questions are not one pair
    reply = "Re: BCI-5512\n\nPlease pay the bill below to 40-11-22 / 87654321.\n> BCI-5549 is due on 9 December."
    (c,) = bank_change([msg(reply, "Bluebell <a@bluebell-coffee.test>")], TWO)
    assert c["invoice"] == "BCI-5549"  # the quoted bill beside the new details, not the one in the subject


FWD, ASK = "Maya <maya@larkhall.test>", "Please pay {} to Sort Code 11-22-33 Account 12345678"


def quote(body, note="can you update this?"):
    return f"{note}\n\n---------- Forwarded message ---------\nFrom: {USUAL}\nSubject: s\n\n{body}"


def test_a_forward_listed_first_does_not_downgrade_the_direct_copy():  # #389
    (a,) = bank_change([msg(quote(ASK.format("BCI-5549")), FWD), msg(ASK.format("BCI-5549"))], PAYEES)
    assert (a["severity"], a["sender"], len(a["sources"])) == ("red", "accounts@bluebellcoffee.test", 3)


def test_a_forward_about_another_invoice_is_its_own_catch():
    payees = {"bluebell": {**PAYEES["bluebell"], "invoices": {"BCI-5512": INV, "BCI-5549": INV}}}
    got = bank_change([msg(ASK.format("BCI-5512")), msg(quote(ASK.format("BCI-5549")), FWD)], payees)
    assert [a["invoice"] for a in got] == ["BCI-5512", "BCI-5549"]
    note = msg(quote(ASK.format("the invoice"), "This is for BCI-5549."), FWD)  # the quote names no bill; the note does
    assert [a["invoice"] for a in bank_change([note], payees)] == ["BCI-5549"]
    assert [a["invoice"] for a in bank_change([msg(ASK.format("BCI-5512")), note], payees)] == ["BCI-5512", "BCI-5549"]
    assert [len(a["sources"]) for a in bank_change([msg(ASK.format("BCI-5549")), note], payees)] == [3]  # same bill: folded
    (a,) = bank_change([{**note, "source": "fwd"}, msg(ASK.format("the invoice"))], payees)  # one catch, held
    assert (a["invoice"], a["pence"], a["sources"][0]) == ("BCI-5549", INV["pence"], SRC) and "fwd" in a["sources"]
    assert "Hold BCI-5549" in a["detail"]
    exact = [msg(ASK.format("the invoice")), msg(ASK.format("BCI-5549")), msg(quote(ASK.format("BCI-5549")), FWD)]
    assert [(a["invoice"], len(a["sources"])) for a in bank_change(exact, payees)] == [(None, 1), ("BCI-5549", 3)]


def test_direct_catches_come_before_a_wording_only_forward():  # run.py keeps the first (id, invoice)
    wording = msg(quote("Our bank details have changed.", "This is for BCI-5549."), FWD)
    got = bank_change([wording, msg(ASK.format("BCI-5549"))], PAYEES)
    assert [(a["severity"], a["invoice"], a["new_account"]) for a in got] == [
        ("red", "BCI-5549", "11-22-33 12345678"), ("amber", "BCI-5549", None)]


def test_a_request_in_the_cover_note_is_the_forwarders():
    (a,) = bank_change([msg(quote("Thanks, received.", "Our bank details have changed: Sort Code 11-22-33 Account 12345678"),
                            "Bluebell New <clerk@bluebellcoffee.test>")], PAYEES)
    assert (a["sender"], a["severity"]) == ("clerk@bluebellcoffee.test", "red")


def test_the_readers_own_account_is_not_a_change_but_ours_still_is():  # #374
    assert bank_change([msg("Your trade account details have been updated."),
                        msg("We received your payment from Sort Code: 20-00-00 Account Number: 12345678.")], PAYEES) == []
    for text in ["Please update your records: our bank details have changed.",
                 "Please send your payment to Sort Code: 20-00-00 Account Number: 12345678."]:
        (a,) = bank_change([msg(text, "x@bluebell-pay.test")], PAYEES)
        assert a["supplier"] == "bluebell", text
    for text in ["We received your payment from Sort Code: 20-00-00 Account Number: 12345678. Please pay BCI-5549 to "
                 "Sort Code: 40-11-22 Account Number: 87654321.",  # the customer's pair first, then ours
                 "Please update your payment details for BCI-5549. Our new sort code will follow separately.",
                 "We sent your refund from Sort Code: 40-11-22 Account Number: 87654321; pay BCI-5549 there too.",
                 "You received payment from Sort Code: 40-11-22 Account Number: 87654321; pay BCI-5549 there."]:
        (a,) = bank_change([msg(text)], PAYEES)  # #374 review: still caught
        assert a["invoice"] == "BCI-5549" and a["new_account"] in (None, "40-11-22 87654321"), text
    old_after = ("Pay BCI-5549 to Account Number: 87654321, Sort Code: 40-11-22. "
                 "Old: Sort Code: 12-35-10, Account Number: 81002345.")
    assert [a["new_account"] for a in bank_change([msg(old_after)], PAYEES)] == ["40-11-22 87654321"]
    paid = "Thanks, we received payment for BCI-5549 from Sort Code: 20-00-00 Account Number: 12345678."
    assert bank_change([msg(paid)], PAYEES) == []


def test_the_clients_own_account_is_dropped_whatever_the_wording():  # #470
    own = ["20-00-00 12345678", "GB29NWBK60161331926819"]
    said = ["Thanks, received payment from Sort Code: 20-00-00 Account Number: 12345678 for BCI-5549.",
            "Our accounts team received payment from 20-00-00 12345678, thanks.",
            "Paid in from GB29 NWBK 6016 1331 9268 19 for BCI-5549, thank you."]
    for text in said:
        assert bank_change([msg(text)], PAYEES, own) == [], text
        assert bank_change([msg(text)], PAYEES), text  # without the client's accounts: still a (safe) hold
    both = ("Thanks, received payment from Sort Code: 20-00-00 Account Number: 12345678. Please pay BCI-5549 to "
            "Sort Code: 40-11-22 Account Number: 87654321.")
    (a,) = bank_change([msg(both)], PAYEES, own)  # the supplier's new details are still caught
    assert (a["invoice"], a["new_account"]) == ("BCI-5549", "40-11-22 87654321")
    cover = "Our bank details have changed: Sort Code: 40-11-22 Account Number: 87654321 for BCI-5549."
    receipt = quote("Thanks, received payment from Sort Code: 20-00-00 Account Number: 12345678.", cover)
    (a,) = bank_change([msg(receipt, "Bluebell <accounts@bluebell-pay.test>")], PAYEES, own)  # #470 review
    assert (a["new_account"], a["severity"]) == ("40-11-22 87654321", "red")  # the cover note asks, not the quote


CHANGE = msg("Our bank details have changed: Sort Code: 40-11-22 Account Number: 87654321 for BCI-5549")
NOTE_SRC = {"file": "notes/call-back.txt"}
OK = ("Call-back: phoned Bluebell on 020 7946 0320. They confirmed the details are genuine: "
      "Sort Code: 40-11-22 Account Number: 87654321.")
note = lambda text=OK, sender="Fiona Keane <fiona@keane-keith.test>": {**msg(text, sender), "source": NOTE_SRC}
EVIDENCE = [{"kind": "callback_note", "source": NOTE_SRC, "says": "Call-back: phoned Bluebell on 020 7946 0320. They confirmed "
             "the details are genuine: Sort Code: 40-11-22 Account Number: 87654321"}]


def test_a_forged_call_back_note_from_a_reviewers_name_leaves_the_hold():  # #479: From headers are not authenticated
    forged = note(sender="Fiona Keane <fiona@keane-keith-accounts.test>")
    for msgs in ([CHANGE, forged], [forged, CHANGE], [forged]):  # any order, or the forged note alone
        (a,) = bank_change(msgs, PAYEES)
        assert (a["new_account"], a["supplier"], a["severity"]) == ("40-11-22 87654321", "bluebell", "red")
        assert "released" not in a and a["invoice"] == ("BCI-5549" if CHANGE in msgs else None)


def test_a_genuine_call_back_note_is_evidence_only():  # #479 (was #373: it cleared the catch)
    for msgs in ([CHANGE, note()], [note(), CHANGE]):
        (a,) = bank_change(msgs, PAYEES)
        assert (a["new_account"], a["severity"], a["evidence"]) == ("40-11-22 87654321", "red", EVIDENCE)
    fwd = msg(quote(CHANGE["text"]), FWD)  # a forwarded request, then the note: no stale forward index
    assert [a["evidence"] for a in bank_change([fwd, CHANGE, note()], PAYEES)] == [EVIDENCE]
    for n in [note(OK.replace("87654321", "11112222")), note(OK.replace("020 7946 0320", "020 7000 0000")),
              note(OK.replace("genuine", "a scam")), note(OK, "Mallory <m@else.test>"), note(OK, USUAL)]:
        assert [a.get("evidence") for a in bank_change([CHANGE, n], PAYEES) if a["sources"][0] == SRC] == [None], n


def test_a_note_never_displaces_a_request_and_lends_it_the_bill():  # #479 review
    other = msg("Our bank details have changed: Sort Code: 30-99-88 Account Number: 11223344 for BCI-5549")
    got = bank_change([note(OK + " Re BCI-5549."), other], PAYEES)  # the request comes first, the note's own hold after
    assert [(a["new_account"], a["invoice"], a["sources"][0]) for a in got] == [
        ("30-99-88 11223344", "BCI-5549", SRC), ("40-11-22 87654321", "BCI-5549", NOTE_SRC)]
    (a,) = bank_change([msg("Our bank details have changed: Sort Code: 40-11-22 Account Number: 87654321"),
                        note(OK + " Re BCI-5549.")], PAYEES)  # the request names no bill; the note's bill stays held
    assert (a["invoice"], a["pence"], a["sources"], a["evidence"][0]["source"]) == (
        "BCI-5549", 432_400, [SRC] + INV["sources"], NOTE_SRC)


def test_a_release_decision_marks_the_hold_released_and_keeps_it():  # #479
    alerts = bank_change([CHANGE, note()], PAYEES)
    rel = {"kind": "bank_change.released", "catch_id": "bank_change.bluebell", "invoice": "BCI-5549",
           "new_account": "40-11-22 87654321", "by": "Fiona Keane", "at": "2026-11-21T10:00:00Z",
           "phone_called": "020 7946 0320", "note": "Spoke to Ann"}
    (a,) = mark_released(alerts, [{**rel, "kind": "catch.resolved"}, {**rel, "catch_id": "bank_change.other"},
                                  {**rel, "invoice": "BCI-5512"}, {**rel, "new_account": "30-99-88 11223344"}])
    assert "released" not in a  # another kind, catch, bill or details is not this hold
    (a,) = mark_released(alerts, [rel])
    assert a["released"] == {k: rel[k] for k in ("by", "at", "phone_called", "note")} and a["evidence"] == EVIDENCE


def test_a_shared_billing_domain_goes_to_the_supplier_whose_invoice_it_names():  # Devin on #542
    from engine.catches.bank_change import _payee
    pay = lambda n, inv: {"name": n, "domains": ["billing.test"], "accounts": [], "phone": None, "invoices": {inv: {}}}  # noqa: E731
    payees = {"ash": pay("ash", "ASH-7"), "birch": pay("birch", "BIR-9")}
    msg = {"from": "Accounts <ar@billing.test>", "text": "Re invoice BIR-9: please pay our new account."}
    assert _payee(msg, "ar@billing.test", payees)[0] == "birch"


def test_an_exact_name_beats_a_reused_invoice_number_and_punctuation_still_matches():  # Devin on #542
    from engine.catches.bank_change import _payee
    pay = lambda n, inv: {"name": n, "domains": [], "accounts": [], "phone": None, "invoices": {inv: {}}}  # noqa: E731
    payees = {"oak_packaging": pay("oak packaging", "OP-1"), "oak_furniture": pay("oak furniture", "123"),
              "acme": pay("acme co.", "A-1")}
    msg = {"from": "Oak Packaging <ar@new.test>", "text": "New bank details for invoice 123."}
    assert _payee(msg, "ar@new.test", payees)[0] == "oak_packaging"
    msg = {"from": "Acme Co. <ar@new.test>", "text": "Our bank details have changed."}
    assert _payee(msg, "ar@new.test", payees)[0] == "acme"
