from engine.paths import PACK
from engine.suppliers import payee_alerts, pdf_lines, price_checks, read_bills, read_pdf_bill

BB = "clients/larkhall/bills/bluebell_coffee_imports_BCI-5549.pdf"
PHISH = "clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml"
ALL = [p.relative_to(PACK).as_posix() for p in (PACK / "clients/larkhall/bills").rglob("*") if p.suffix in (".pdf", ".xml")]
EMAILS = [p.relative_to(PACK).as_posix() for p in (PACK / "clients/larkhall/email").glob("*.eml")]
PRICES = [p.relative_to(PACK).as_posix() for p in (PACK / "clients/larkhall/price-lists").glob("*.pdf")]


def test_pdf_text_decodes_pound_sign():
    assert {"Total Payable", "£4,324.00"} <= {l["text"] for l in pdf_lines(BB)}


def test_pdf_bill_matches_xml():
    pdf = read_pdf_bill(BB)
    assert (pdf["id"], pdf["payable_pence"], pdf["due"]) == ("BCI-5549", 432_400, "2026-12-09")
    assert (pdf["sort_code"], pdf["account"], pdf["domain"]) == ("12-35-10", "81002345", "bluebellcoffee.test")


def test_bills_counted_once():
    bills = read_bills(ALL)
    ids = [b["id"] for b in bills]
    assert len(ids) == len(set(ids)) == len(list((PACK / "clients/larkhall/bills").glob("*.pdf")))
    bci = {b["id"]: b for b in bills}["BCI-5549"]
    assert bci["format"] == "ubl+pdf" and bci["payable_pence"] == 432_400 and bci["due"] == "2026-12-09"
    assert (bci["sort_code"], bci["account"]) == ("12-35-10", "81002345")
    assert [s["file"].endswith(".xml") for s in bci["sources"]] == [True, False]
    assert sum(b["payable_pence"] for b in bills if b["supplier"].startswith("bluebell")) == 608_000 + 360_000 + 432_400


def test_bluebell_phish_alert():
    (a,) = payee_alerts(read_bills(ALL), EMAILS)
    assert a["id"] == "phish.bluebell" and a["severity"] == "red" and a["payment_held"]
    assert a["invoice"] == "BCI-5549" and a["amount"]["pence"] == 432_400 and a["amount"]["display"] == "£4,324.00"
    assert a["sender_domain"] == "bluebell-coffee.test" and a["known_domains"] == ["bluebellcoffee.test"]
    assert a["new_account"] == "12-39-99 99887766" and a["known_accounts"] == ["12-35-10 81002345"]
    assert a["action"] == "Phone Bluebell on their known number" and a["known_phone"] == "020 7946 0320"
    files = [s["file"] for s in a["sources"]]
    assert files[0] == PHISH and BB in files and a["sources"][0]["line"] == 18


def test_price_list_expiry_and_prices():
    r = price_checks(read_bills(ALL), PRICES)
    (flag,) = [f for f in r["flags"] if f["id"] == "price.expiry.bluebell"]
    assert flag["ends"] == "2026-12-31" and flag["sources"][0]["page"] == 1
    guji = next(c for c in r["checks"] if c["invoice"] == "BCI-5549")
    assert guji["item"].startswith("Ethiopia Guji") and guji["billed_pence"] == guji["listed_pence"] == 940 and guji["ok"]


def test_every_source_exists():
    r = price_checks(read_bills(ALL), PRICES)
    for s in [s for a in payee_alerts(read_bills(ALL), EMAILS) for s in a["sources"]] + [s for c in r["checks"] for s in c["sources"]]:
        assert (PACK / s["file"]).exists() and ("line" in s or "row" in s or "page" in s)


def test_a_non_utf8_email_does_not_abort_the_build(tmp_path, monkeypatch):
    import engine.sources
    import engine.suppliers
    (tmp_path / "clients/larkhall/email").mkdir(parents=True)
    (tmp_path / "clients/larkhall/email/latin1.eml").write_bytes(
        b"From: Bluebell <accounts@bluebell-coffee.test>\nSubject: Updated bank details\nMessage-ID: <l1@x>\n"
        b"Content-Type: text/plain; charset=iso-8859-1\nContent-Transfer-Encoding: 8bit\n\n"
        b"Please pay BCI-5549 (\xa34,324.00) to new details.\nSort Code: 12-39-99\nAccount Number: 99887766\n")
    monkeypatch.setattr(engine.sources, "PACK", tmp_path)
    monkeypatch.setattr(engine.suppliers, "PACK", tmp_path)
    bill = {"id": "BCI-5549", "supplier": "bluebell_coffee", "domain": "bluebellcoffee.test", "sort_code": "12-35-10",
            "account": "81002345", "phone": None, "payable_pence": 432_400, "due": "2026-12-09",
            "sources": [{"file": BB, "page": 1}]}
    (a,) = payee_alerts([bill], ["clients/larkhall/email/latin1.eml"])
    assert a["new_account"] == "12-39-99 99887766" and a["sources"][0]["line"] == 8
    # #431: the original names no bill; only the client's forward does. Cite each for what it shows.
    ask = b"Our bank details have changed.\nSort Code: 12-39-99\nAccount Number: 99887766\n"
    (tmp_path / "clients/larkhall/email/a_original.eml").write_bytes(
        b"From: Bluebell <accounts@bluebell-coffee.test>\nSubject: New bank details\nMessage-ID: <o1@x>\n\n" + ask)
    (tmp_path / "clients/larkhall/email/b_forward.eml").write_bytes(
        b"From: Maya <maya@larkhall.test>\nSubject: Fwd: New bank details\nMessage-ID: <f1@x>\n\n"
        b"We already paid BCI-55490.\nIs this about BCI-5549? Holding it for now.\n\n---------- Forwarded message ---------\n"
        b"From: Bluebell <accounts@bluebell-coffee.test>\n\n" + ask)
    (a,) = payee_alerts([bill], ["clients/larkhall/email/a_original.eml", "clients/larkhall/email/b_forward.eml"])
    sent, named = a["sources"][:2]
    assert (a["invoice"], a["sender_domain"]) == ("BCI-5549", "bluebell-coffee.test")
    assert (sent["message_id"], sent["excerpt"]) == ("<o1@x>", "Sort Code: 12-39-99")
    # #528 review: cite the line naming BCI-5549 itself, never the BCI-55490 line above it
    assert (named["message_id"], named["line"]) == ("<f1@x>", 6) and named["excerpt"].startswith("Is this about BCI-5549")
    assert "another message names BCI-5549" in a["detail"] and a["sources"][2:] == bill["sources"]


def test_a_quoted_printable_body_is_cited_at_its_line_and_a_longer_invoice_is_not_a_match(tmp_path, monkeypatch):  # #513
    import engine.sources
    import engine.suppliers
    monkeypatch.setattr(engine.sources, "PACK", tmp_path)
    monkeypatch.setattr(engine.suppliers, "PACK", tmp_path)
    (tmp_path / "m.eml").write_bytes(b"From: B <a@b.test>\nMessage-ID: <q1@x>\nContent-Transfer-Encoding: quoted-printable\n\n"
                                     b"Paid BCI-55490 last week.\nPlease pay=20BCI-5549 now.\n")
    src = engine.suppliers._cite_line({"file": "m.eml"}, "BCI-5549")
    assert (src["line"], src["excerpt"]) == (6, "Please pay BCI-5549 now.")


def test_an_email_naming_bill_1234_does_not_name_bill_123():  # #513
    from engine.catches.bank_change import _names
    assert not _names("123", "Please pay invoice 1234 to our new account")
    assert not _names("INV-12", "INV-123 is due") and _names("INV-12", "Pay INV-12, thanks")
