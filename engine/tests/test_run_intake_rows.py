"""#432: `engine run` reads rows `POST /api/intake` wrote (receipts, forwarded email) on every store adapter."""
from email.message import EmailMessage

from engine.email_intake import ingest
from engine.intake import intake
from engine.run import bank_change, missing_receipts_check, vat_threshold

CLIENTS = [{"id": "larkhall", "emails": ["ann@larkhall.example", "@beansupply.example"]}]
BILL = {"id": "INV-9", "supplier": "beansupply", "domain": "beansupply.example", "sort_code": "20-41-07",
        "account": "63019284", "phone": None, "due": "2026-12-09", "payable_pence": 84_000}
ASK = "Our bank details have changed. Please pay INV-9 to Sort Code: 40-11-22 Account Number: 87654321.\n"


def put(s, name, kind, fields, tmp_path):
    f = tmp_path / name
    f.write_text(name)
    s.put_file("f1", "larkhall", f, kind, lambda _p: [(fields, name, name)])


def rows(s, kind):
    return list(s.rows("f1", "larkhall", kind))


def test_intake_receipts_dated_or_undated_leave_vat_turnover_unchanged(make, tmp_path):
    s = make(tmp_path / "store")
    put(s, "sale.json", "document", {"date": "2026-10-15", "pence": 9_000_000}, tmp_path)
    params = {"registered": False, "as_of": "2026-11", "name": "A"}
    before = vat_threshold(rows(s, "document"), params)
    assert before["catches"] and before["catches"][0]["pence"] == 9_000_000
    put(s, "r1.jpg", "document", {"doc_type": "receipt", "date": "2026-10-20", "pence": 500_000}, tmp_path)
    put(s, "r2.jpg", "document", {"doc_type": "receipt", "pence": 700_000}, tmp_path)  # undated: no date to slice
    after = vat_threshold(rows(s, "document"), params)
    assert after == before


def forward(marker):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Date"] = "Ann <ann@larkhall.example>", "sample@in.example", "Fwd: bank", "Mon, 30 Nov 2026 09:00:00 +0000"
    m["Message-ID"] = "<fwd-bc@larkhall.example>"
    if marker:
        m.set_content("Is this right?\n\n---------- Forwarded message ---------\nFrom: Accounts <accounts@beansupply.example>\n"
                      "Date: Fri, 27 Nov 2026 14:15:00 +0000\nSubject: bank\n\n" + ASK)
    else:
        m.set_content("Is this right?")
        inner = EmailMessage()
        inner["From"], inner["To"], inner["Subject"] = "Accounts <accounts@beansupply.example>", "ann@larkhall.example", "bank"
        inner["Date"], inner["Message-ID"] = "Fri, 27 Nov 2026 14:15:00 +0000", "<bc@beansupply.example>"
        inner.set_content(ASK)
        m.add_attachment(inner)
    return m.as_bytes()


def direct():
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Message-ID"] = "accounts@beansupply.example", "sample@in.example", "bank", "<d@beansupply.example>"
    m["Date"] = "Fri, 27 Nov 2026 14:15:00 +0000"
    m.set_content(ASK)
    return m.as_bytes()


def test_a_forwarded_intake_email_is_judged_as_its_original_sender(make, tmp_path):
    for marker in (True, False):
        s = make(tmp_path / f"store{marker}")
        put(s, "bill.json", "document", BILL, tmp_path)
        ingest(s, "f1", CLIENTS, forward(marker), lambda n, d: {"ok": False})
        (msg,) = rows(s, "message")
        assert msg.fields["from"] == "ann@larkhall.example" and msg.fields["original_from"] == "accounts@beansupply.example"
        (a,) = bank_change(rows(s, "document") + rows(s, "message"), {})["catches"]
        assert (a["sender"], a["invoice"], a["severity"]) == ("accounts@beansupply.example", "INV-9", "red")
        ingest(s, "f1", CLIENTS, direct(), lambda n, d: {"ok": False})  # a direct copy: still one catch
        assert len(bank_change(rows(s, "document") + rows(s, "message"), {})["catches"]) == 1


def test_an_intake_row_from_before_doc_type_is_not_a_sale(make, tmp_path):  # #471
    s = make(tmp_path / "store")
    put(s, "sale.json", "document", {"date": "2026-10-15", "pence": 9_000_000}, tmp_path)
    params = {"registered": False, "as_of": "2026-11", "name": "A"}
    before = vat_threshold(rows(s, "document"), params)
    old = {"channel": "upload", "status": "read", "filename": "r.jpg", "supplier": "Screwfix"}  # no doc_type
    put(s, "r1.jpg", "document", {**old, "date": "2026-10-20", "pence": 500_000}, tmp_path)
    put(s, "r2.jpg", "document", {**old, "date": None, "pence": 700_000}, tmp_path)  # undated
    assert vat_threshold(rows(s, "document"), params) == before


def test_one_bill_stored_by_intake_and_a_manifest_covers_one_payment(make, tmp_path):  # #471
    s, p = make(tmp_path / "store"), tmp_path / "bill.pdf"
    p.write_bytes(b"bill")
    read = {"ok": True, "pence": 84_000, "supplier": "Bean Supply", "date": "2026-11-02"}
    intake(s, "f1", "larkhall", channel="upload", file_bytes=p.read_bytes(), filename="bill.pdf", read=read)
    bill = {**BILL, "supplier": "Bean Supply", "due": "2026-11-02"}
    s.put_file("f1", "larkhall", p, "document", lambda _p: [(bill, 1, "bill")], logical_path="bills/b.pdf",
               parser_version="pdf:a")
    pay = {"date": "2026-11-02", "out": 84_000, "description": "BEAN SUPPLY"}
    put(s, "bank.json", "transaction", pay, tmp_path)
    put(s, "bank2.json", "transaction", {**pay, "date": "2026-11-03"}, tmp_path)
    assert len(rows(s, "document")) == 2  # two readings of one file
    assert len(missing_receipts_check(rows(s, None), {})["missing"]) == 1


def test_a_file_of_many_bills_covers_one_payment_each(make, tmp_path):  # #471 review: a Xero sync or a sheet
    s, f = make(tmp_path / "store"), tmp_path / "invoices.json"
    f.write_text("{}")
    bills = [({**BILL, "id": i, "supplier": "Bean Supply", "due": "2026-11-02"}, i, i) for i in ("B-1", "B-2")]
    s.put_file("f1", "larkhall", f, "document", lambda _p: bills, logical_path="xero/invoices.json")
    pay = {"date": "2026-11-02", "out": 84_000, "description": "BEAN SUPPLY"}
    put(s, "bank.json", "transaction", pay, tmp_path)
    put(s, "bank2.json", "transaction", {**pay, "date": "2026-11-03"}, tmp_path)
    assert missing_receipts_check(rows(s, None), {})["missing"] == []
