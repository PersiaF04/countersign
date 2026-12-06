from pathlib import Path

import pytest

from engine.email_intake import INBOX, flags, ingest, parse_eml, route
from engine.evidence import FileEvidenceStore

FIX = Path(__file__).parent / "fixtures" / "email"
CLIENTS = [{"id": "larkhall", "emails": ["ann@larkhall.example", "@beansupply.example"]},
           {"id": "carter", "emails": ["@carter.example"]}]
GOOD = {"ok": True, "replayed": False, "supplier": "Bean Supply", "pence": 8400, "date": "2026-11-27"}
reads = []


def read(name, data):
    reads.append(name)
    return GOOD


def eml(name):
    return (FIX / name).read_bytes()


def test_plain_email_with_pdf_is_one_message_and_one_intake(tmp_path):
    s = FileEvidenceStore(tmp_path)
    e = parse_eml(eml("plain_pdf.eml"))
    assert (e.sender, e.subject, e.message_id) == ("ann@larkhall.example", "Receipt for October", "<plain-1@larkhall.example>")
    assert e.attachments[0][:2] == ("receipt.pdf", "application/pdf") and e.attachments[0][2].startswith(b"%PDF")
    out = ingest(s, "sample", CLIENTS, eml("plain_pdf.eml"), read)
    assert out["client_id"] == "larkhall" and out["attachments"][0]["channel"] == "email"
    msgs = s.rows("sample", "larkhall", "message")
    assert len(msgs) == 1 and msgs[0].fields["attachments"] == ["receipt.pdf"] and msgs[0].fields["flags"] == []
    assert len(s.rows("sample", "larkhall", "document")) == 1


def test_forwarded_invoice_routes_by_original_sender():
    for name, date in [("forwarded.eml", "Fri, 27 Nov 2026 14:15:00 +0000"),
                       ("forwarded_rfc822.eml", "Thu, 26 Nov 2026 08:00:00 +0000")]:
        e = parse_eml(eml(name))
        assert (e.original_sender, e.original_date) == ("accounts@beansupply.example", date)
        assert route(e, "sample", CLIENTS) == ("larkhall", "known sender accounts@beansupply.example")


def test_plus_address_routes_and_unknown_sender_goes_to_inbox(tmp_path):
    assert route(parse_eml(eml("plus_address.eml")), "sample", CLIENTS)[0] == "larkhall"
    s = FileEvidenceStore(tmp_path)
    reads.clear()
    out = ingest(s, "sample", CLIENTS, eml("unknown.eml"), read)
    assert (out["client_id"], out["reason"]) == (None, "unknown sender")
    assert len(s.rows("sample", INBOX, "message")) == 1 and s.rows("sample", "larkhall") == [] and reads == []


def test_same_email_twice_is_stored_once(tmp_path):
    s = FileEvidenceStore(tmp_path)
    raw = eml("plain_pdf.eml")
    ingest(s, "sample", CLIENTS, raw, read)
    again = ingest(s, "sample", CLIENTS, raw.replace(b"From:", b"Received: by relay\nFrom:", 1), read)
    assert again["duplicate"] is True
    ingest(s, "sample", CLIENTS, raw, read)
    assert len(s.rows("sample", "larkhall", "message")) == 1 and len(s.rows("sample", "larkhall", "document")) == 1


def test_bank_change_email_is_flagged_and_html_is_stripped(tmp_path):
    e = parse_eml(eml("bank_change.eml"))
    assert "<b>" not in e.text and "x()" not in e.text and "new bank details" in e.text
    s = FileEvidenceStore(tmp_path)
    ingest(s, "sample", CLIENTS, eml("bank_change.eml"), read)
    assert s.rows("sample", "larkhall", "message")[0].fields["flags"] == ["bank_change"]


def test_two_client_plus_addresses_stay_unrouted():
    raw = eml("plus_address.eml").replace(b"To:", b"Cc: sample+carter@in.countersign.example\nTo:", 1)
    assert route(parse_eml(raw), "sample", CLIENTS) == (None, "ambiguous plus addresses: carter, larkhall")


def test_html_forward_keeps_the_original_sender():
    raw = (b"From: ann@webmail.example\nTo: sample@in.countersign.example\nSubject: Fwd\nMessage-ID: <h-1@x>\n"
           b"Content-Type: text/html\n\n<p>See below</p><div>---------- Forwarded message ---------<br>"
           b"From: Accounts &lt;accounts@beansupply.example&gt;<br>Date: Fri, 27 Nov 2026<br></div>\n")
    assert route(parse_eml(raw), "sample", CLIENTS)[0] == "larkhall"


def test_redelivery_retries_an_attachment_that_failed(tmp_path):
    s = FileEvidenceStore(tmp_path)

    def broken(name, data):
        raise RuntimeError("reader down")
    with pytest.raises(RuntimeError):
        ingest(s, "sample", CLIENTS, eml("plain_pdf.eml"), broken)
    reads.clear()
    assert ingest(s, "sample", CLIENTS, eml("plain_pdf.eml"), read)["duplicate"] is True
    ingest(s, "sample", CLIENTS, eml("plain_pdf.eml"), read)
    assert reads == ["receipt.pdf"] and len(s.rows("sample", "larkhall", "document")) == 1
    rewritten = eml("plain_pdf.eml").replace(b"Hi, receipt", b"Hi again, receipt", 1).replace(b"JVBERi", b"JVBERj", 1)
    ingest(s, "sample", CLIENTS, rewritten, read)  # same Message-ID, other bytes: the archived email wins
    assert reads == ["receipt.pdf"] and len(s.rows("sample", "larkhall")) == 2


def test_bank_change_split_by_an_html_line_break_is_flagged():
    raw = (b"From: a@b.example\nTo: sample@in.countersign.example\nSubject: Note\nMessage-ID: <h-2@x>\n"
           b"Content-Type: text/html\n\n<p>We have changed our<br>bank details today</p>\n")
    assert flags(parse_eml(raw)) == ["bank_change"]


def test_envelope_recipient_routes_only_when_no_header_has_a_plus_address():
    bcc = parse_eml(eml("plus_address.eml").replace(b"sample+larkhall@", b"in@", 1))
    assert route(bcc, "sample", CLIENTS) == (None, "unknown sender")
    assert route(bcc, "sample", CLIENTS, ["Sample+Carter@in.countersign.example"]) == (
        "carter", "envelope recipient sample+carter")
    assert route(bcc, "sample", CLIENTS, ["sample+nobody@x.example", "other+carter@x.example"]) == (None, "unknown sender")
    both = ["sample+carter@x.example", "sample+larkhall@x.example"]
    assert route(bcc, "sample", CLIENTS, both) == (None, "ambiguous envelope recipients: carter, larkhall")
    headed = parse_eml(eml("plus_address.eml"))  # the header's plus-address wins over the envelope
    assert route(headed, "sample", CLIENTS, ["sample+carter@x.example"]) == ("larkhall", "plus address sample+larkhall")
