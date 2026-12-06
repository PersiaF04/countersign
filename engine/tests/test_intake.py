import pytest

from engine.evidence import FileEvidenceStore
from engine.intake import approve, intake, match_pending
from test_catch_missing_receipts import larkhall

GOOD = {"ok": True, "replayed": False, "supplier": "London Direct", "pence": 8400, "date": "2026-10-03"}
LD = {"date": "2026-10-03", "pence": 8400, "payee": "CARD 1234 LONDON DIRECT ONLINE", "source": {"file": "b.csv", "row": 7}}


def put(store, read, channel="telegram", data=b"photo-1"):
    return intake(store, "firm", "larkhall", channel=channel, file_bytes=data, filename="IMG_1.jpg", read=read)


def test_same_photo_on_two_channels_is_one_document(tmp_path):
    s = FileEvidenceStore(tmp_path)
    a, b = put(s, GOOD), put(s, GOOD, channel="email")
    assert a == b == {"file_id": a["file_id"], "status": "read", "channel": "telegram"}
    docs = s.rows("firm", "larkhall", "document")
    assert len(docs) == 1 and docs[0].fields["filename"] == "IMG_1.jpg"


@pytest.mark.parametrize("read", [
    {"ok": False, "replayed": False, "supplier": None, "pence": None, "date": None},
    dict(GOOD, replayed=True),
])
def test_failed_or_replayed_read_is_unread_and_never_matches(tmp_path, read):
    s = FileEvidenceStore(tmp_path)
    assert put(s, read)["status"] == "unread"
    assert s.rows("firm", "larkhall", "document") == [] and len(s.rows("firm", "larkhall", "file")) == 1
    out = match_pending(s, "firm", "larkhall", [LD])
    assert out["proposals"] == [] and out["missing"] == [LD]


def test_bad_channel_and_bad_approval_are_refused(tmp_path):
    s = FileEvidenceStore(tmp_path)
    with pytest.raises(ValueError):
        put(s, GOOD, channel="fax")
    with pytest.raises(ValueError):
        approve(s, "firm", "larkhall", "m-nope", "Fiona")


def test_larkhall_missing_84_is_proposed_then_approved(tmp_path):
    s = FileEvidenceStore(tmp_path)
    bank, _ = larkhall()
    put(s, GOOD, channel="whatsapp")
    out = match_pending(s, "firm", "larkhall", bank)
    assert len(out["proposals"]) == 1
    p = out["proposals"][0]
    assert p["status"] == "awaiting_reviewer" and p["line"]["pence"] == 8400
    assert p["line"]["source"] == {"file": "clients/larkhall/bank/2026-10.csv", "row": 7}
    assert p["document"]["channel"] == "whatsapp"
    assert 8400 not in [m["pence"] for m in out["missing"]]
    d = approve(s, "firm", "larkhall", p["match_id"], "Fiona")
    assert d["status"] == "received" and d["by"] == "Fiona" and d["at"]
    rows = s.rows("firm", "larkhall", "decision")
    assert [r.fields["match_id"] for r in rows] == [p["match_id"]]
    again = match_pending(s, "firm", "larkhall", bank)
    assert again["proposals"] == [] and 8400 not in [m["pence"] for m in again["missing"]]
    assert len(again["missing"]) == len(bank) - 1
