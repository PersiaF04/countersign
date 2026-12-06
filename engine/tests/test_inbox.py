from engine.paths import PACK
from engine.inbox import ingest, this_week

WEEK = PACK / "this-week" / "larkhall"


def test_import_twice_adds_nothing():
    seen = {}
    first = ingest(WEEK.rglob("*"), seen)
    second = ingest(WEEK.rglob("*"), seen)
    assert sum(i["records"] for i in first["imported"]) > 0
    assert second["imported"] == [] and second["needs_person"] == []
    assert len(second["duplicates"]) == len(first["imported"]) + len(first["needs_person"])
    assert all(d["reason"].startswith("already imported: ") for d in second["duplicates"])


def test_steamline_email_is_an_email():
    hit = [i for i in this_week()["imported"] if i["file"].endswith("fwd_steamline_supply.eml")]
    assert hit and hit[0]["kind"] == "email" and hit[0]["records"] == 1


def test_receipt_photos_need_a_person():
    people = {n["file"].rsplit("/", 1)[-1] for n in this_week()["needs_person"]}
    assert {"00000009-PHOTO-2026-12-02-07-42-10.jpg", "00000010-PHOTO-2026-12-02-07-42-35.jpg"} <= people


def test_chat_and_transcript_by_content():
    kinds = {i["file"].rsplit("/", 1)[-1]: i["kind"] for i in this_week()["imported"]}
    assert kinds["_chat.txt"] == "whatsapp_chat"
    assert kinds["00000008-AUDIO-2026-12-02-07-41-00.txt"] == "transcript"


def test_bank_csv_other_column_order_and_name(tmp_path):
    f = tmp_path / "statement.dat"
    f.write_text("Balance,Credit Amount,Debit Amount,Transaction Description,Account Number,Sort Code,"
                 "Transaction Type,Transaction Date\n31918.61,1839.90,,PILGRIM LCR-1178,12345678,12-34-56,FPI,01/09/2026\n",
                 encoding="cp1252")
    got = ingest([f])["imported"]
    assert got[0]["kind"] == "bank_csv" and got[0]["records"] == 1
