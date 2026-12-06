import hashlib
import json
from pathlib import Path

import pytest

from engine.email_intake import INBOX
from engine.intake_cli import main, submit
from engine.evidence_sqlite import SqliteEvidenceStore
from engine.run import evidence_store

FIX = Path(__file__).parent / "fixtures" / "email"
CLIENTS = [{"id": "larkhall", "emails": ["ann@larkhall.example"]}]
JPEG = b"\xff\xd8\xffjpeg"
LINE = {"date": "2026-10-03", "pence": -4799, "payee": "LONDON DIRECT ONLINE"}  # money out is negative in the store
READ = {"amount_pence": 4799, "date": "2026-10-04", "supplier": "London Direct", "replayed": False}


def test_a_read_receipt_is_proposed_against_the_bank_line_and_a_resend_is_a_duplicate(make, tmp_path):
    s = make(tmp_path / "store")
    bank = tmp_path / "bank.json"
    bank.write_text("{}")
    s.put_file("sample", "larkhall", bank, "transaction", lambda _p: [(LINE, 2, "03/10 LONDON DIRECT ONLINE 47.99")])
    first = submit(s, "sample", CLIENTS, channel="whatsapp", data=b"\xff\xd8\xffjpeg", filename="r.jpg",
                   client="larkhall", read=READ, meta={"sender": "+447700900001", "received_at": "2026-10-04T09:00:00Z"})
    assert first["duplicate"] is False and first["needs_review"] is True
    assert first["stored"]["path"] == f"sample/larkhall/{first['stored']['hash']}.jpg"
    m = first["proposal"].pop("match")
    assert first["proposal"] == {"client": "larkhall", "kind": "document"}
    assert (m["bank_line"]["pence"], m["confidence"]) == (4799, "high") and "1 day(s)" in m["reason"]
    again = submit(s, "sample", CLIENTS, channel="upload", data=b"\xff\xd8\xffjpeg", filename="other.jpg", client="larkhall")
    assert again["id"] == first["id"] and again["duplicate"] is True
    doc = next(r for r in s.rows("sample", "larkhall", "document"))
    assert doc.fields["sender"] == "+447700900001" and doc.fields["channel"] == "whatsapp"


def test_no_client_goes_unrouted_to_the_inbox_with_no_match(make, tmp_path):
    out = submit(make(tmp_path), "sample", CLIENTS, channel="telegram", data=b"%PDF-1.7", filename="x.pdf", read=READ)
    assert out["proposal"] == {"client": INBOX, "kind": "document"}


def test_an_email_is_routed_by_the_engine_and_stored_as_a_message(make, tmp_path):
    raw = (FIX / "plain_pdf.eml").read_bytes()
    out = submit(make(tmp_path), "sample", CLIENTS, channel="email", data=raw, filename="m.eml", client=None)
    assert out["proposal"] == {"client": "larkhall", "kind": "message"} and out["stored"]["path"].endswith(".bin")


def test_a_redelivered_email_points_at_the_first_stored_copy(make, tmp_path):  # #227
    s, raw = make(tmp_path), (FIX / "plain_pdf.eml").read_bytes()
    first = submit(s, "sample", CLIENTS, channel="email", data=raw, filename="m.eml")
    again = submit(s, "sample", CLIENTS, channel="email", data=b"Received: by relay.example\r\n" + raw, filename="m.eml")
    assert again["duplicate"] is True and (again["id"], again["stored"]) == (first["id"], first["stored"])


def test_unknown_client_and_bad_channel_are_refused(make, tmp_path):
    with pytest.raises(ValueError, match="unknown client"):
        submit(make(tmp_path), "sample", CLIENTS, channel="upload", data=b"a", filename="a.csv", client="nobody")
    with pytest.raises(ValueError, match="bad channel"):
        submit(make(tmp_path), "sample", CLIENTS, channel="fax", data=b"a", filename="a.csv")


def test_cli_prints_the_response_and_exits_2_on_a_bad_request(tmp_path, capsys):
    f = tmp_path / "in"
    f.write_bytes(b"date,amount\n")
    args = ["--firm", "sample", "--store", str(tmp_path / "s"), "--file", str(f), "--name", "a.csv", "--channel", "upload"]
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["proposal"] == {"client": INBOX, "kind": "file"}
    assert main([*args, "--client", "nobody"]) == 2
    assert "unknown client" in json.loads(capsys.readouterr().out)["error"]


def test_cli_db_keeps_originals_where_engine_run_reads_them(tmp_path, monkeypatch, capsys):  # #339
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    monkeypatch.setenv("COUNTERSIGN_FILES", str(tmp_path / "originals"))
    f = tmp_path / "in"
    f.write_bytes(JPEG)
    args = ["--firm", "sample", "--db", str(tmp_path / "c.db"), "--file", str(f), "--name", "r.jpg", "--channel", "upload"]
    assert main([*args, "--client", "larkhall"]) == 0
    file_id = json.loads(capsys.readouterr().out)["id"]
    assert (tmp_path / "originals" / "sample" / "larkhall").is_dir() and not (tmp_path / "c.db.files").exists()
    assert evidence_store().open_file("sample", "larkhall", file_id) == JPEG


def test_originals_intake_wrote_to_db_files_before_339_still_open(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("COUNTERSIGN_FILES", raising=False)
    f = tmp_path / "in"
    f.write_bytes(JPEG)
    args = ["--firm", "sample", "--db", str(tmp_path / "c.db"), "--file", str(f), "--name", "r.jpg", "--channel", "upload"]
    assert main([*args, "--client", "larkhall"]) == 0  # the old layout: originals in <db>.files
    file_id = json.loads(capsys.readouterr().out)["id"]
    moved = SqliteEvidenceStore(tmp_path / "c.db", tmp_path / "originals")
    assert moved.open_file("sample", "larkhall", file_id) == JPEG


def test_bytes_a_manifest_imported_first_keep_their_rows(make, tmp_path):
    s, bill = make(tmp_path / "store"), tmp_path / "bill.pdf"
    bill.write_bytes(b"%PDF-bill")
    s.put_file("sample", "larkhall", bill, "document", lambda _p: [({"supplier": "Bluebell", "payable_pence": 432400}, 1, "x")])
    out = submit(s, "sample", CLIENTS, channel="upload", data=b"%PDF-bill", filename="b.pdf", client="larkhall", read=READ)
    assert (out["duplicate"], out["proposal"]) == (True, {"client": "larkhall", "kind": "document"})
    assert [r.fields for r in s.rows("sample", "larkhall")] == [{"supplier": "Bluebell", "payable_pence": 432400}]


def test_run_checks_read_an_intake_store(make, tmp_path):
    from engine.run import bank_change
    s = make(tmp_path)
    submit(s, "sample", CLIENTS, channel="email", data=(FIX / "plain_pdf.eml").read_bytes(), filename="m.eml")
    submit(s, "sample", CLIENTS, channel="upload", data=b"%PDF-r", filename="r.pdf", client="larkhall", read=READ)
    rows = s.rows("sample", "larkhall")
    assert bank_change(rows, {}) == {"catches": []}  # the email row carries its text
    assert [r.fields["doc_type"] for r in rows if r.kind == "document"] == ["receipt"]  # a purchase, for the VAT check


@pytest.mark.parametrize("source", ["xero", None])
def test_a_xero_clients_receipt_matches_its_synced_bank_line(tmp_path, capsys, source):  # #444
    from engine.connectors.xero_map import XERO_ROOT
    from engine.evidence import FileEvidenceStore
    (c := tmp_path / "firm" / "clients" / "x").mkdir(parents=True)
    c.joinpath("client.json").write_text(json.dumps({"id": "x", "firmId": "sample", **({"source": source} if source else {})}))
    (snap := tmp_path / "bank-transactions.json").write_text("{}")
    line = {**LINE, "type": "SPEND"}
    FileEvidenceStore(tmp_path / "s" / XERO_ROOT).put_file("sample", "x", snap, "transaction", lambda _p: [(line, 1, "x")],
                                                           logical_path="xero/bank-transactions.json")
    (f := tmp_path / "r.jpg").write_bytes(b"\xff\xd8\xffjpeg")
    assert main(["--firm", "sample", "--firm-dir", str(tmp_path / "firm"), "--store", str(tmp_path / "s"), "--file", str(f),
                 "--name", "r.jpg", "--channel", "upload", "--client", "x", "--read", json.dumps(READ)]) == 0
    match = json.loads(capsys.readouterr().out)["proposal"].get("match")
    assert (match and match["bank_line"]["pence"]) == (4799 if source else None)


GO_T1 = "https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=t1"


def test_a_payment_in_the_bank_csv_and_the_xero_sync_takes_one_receipt(tmp_path):  # #473
    from engine.connectors.xero_map import XERO_ROOT
    from engine.evidence import FileEvidenceStore
    s, xero = FileEvidenceStore(tmp_path / "s"), FileEvidenceStore(tmp_path / "s" / XERO_ROOT)
    (bank := tmp_path / "bank.csv").write_text("x")
    s.put_file("sample", "x", bank, "transaction", lambda _p: [(LINE, 2, "03/10 LONDON DIRECT ONLINE 47.99")])
    (snap := tmp_path / "bank-transactions.json").write_text("{}")
    synced = {**LINE, "payee": "London Direct", "type": "SPEND", "source": {"system": "xero", "id": "t1", "url": GO_T1}}
    xero.put_file("sample", "x", snap, "transaction", lambda _p: [(synced, "t1", "x")])
    clients = [{"id": "x", "source": "xero"}]
    got = [submit(s, "sample", clients, channel="upload", data=data, filename="r.jpg", client="x",
                  read={**READ, "date": day}, xero=lambda: xero)["proposal"].get("match")
           for data, day in ((b"\xff\xd8\xffone", "2026-10-04"), (b"\xff\xd8\xfftwo", "2026-10-05"))]
    assert got[0]["bank_line"]["pence"] == 4799 and len(got[0]["bank_line"]["sources"]) == 2
    assert [s.get("url") for s in got[0]["bank_line"]["sources"]] == [None, GO_T1]  # the synced row opens in Xero (#429)
    assert got[1] is None  # one payment: the second receipt has no line left to cover


def test_cli_routes_an_email_by_its_envelope_recipient_without_changing_the_bytes(tmp_path, capsys):  # #567
    raw = b"From: someone@nowhere.example\r\nTo: in@firm.example\r\nMessage-ID: <e1@x>\r\nSubject: hi\r\n\r\nbody\r\n"
    (tmp_path / "m").write_bytes(raw)
    firm = tmp_path / "firm" / "clients" / "larkhall"
    firm.mkdir(parents=True)
    (firm / "client.json").write_text(json.dumps({"id": "larkhall", "firmId": "sample"}))
    args = ["--firm", "sample", "--firm-dir", str(tmp_path / "firm"), "--store", str(tmp_path / "s"), "--file",
            str(tmp_path / "m"), "--name", "message.eml", "--channel", "email", "--envelope-to", "sample+larkhall@in.example"]
    assert main(args) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["proposal"]["client"] == "larkhall"
    assert hashlib.sha256(raw).hexdigest() == out["stored"]["hash"]
