"""#432: `engine run` reads rows `POST /api/intake` wrote (receipts, forwarded email) on every store adapter."""
from email.message import EmailMessage

from engine.email_intake import ingest
from engine.run import bank_change, vat_threshold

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
