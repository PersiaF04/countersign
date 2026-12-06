import json

import pytest

from engine.evidence import FileEvidenceStore
from engine.intake import approve, intake, match_pending
from engine.intake_replay import OUT as REPLAY, build as build_replay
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
    assert [r.fields["match_id"] for r in s.rows("firm", "larkhall", "decision")] == [p["match_id"]]
    again = match_pending(s, "firm", "larkhall", bank)
    assert again["proposals"] == [] and 8400 not in [m["pence"] for m in again["missing"]]
    assert len(again["missing"]) == len(bank) - 1


def ld(d):
    return dict(LD, date=d, source={"file": "b.csv", "row": d})


@pytest.mark.parametrize("bad", ["3/10/2026", "2026-13-40", 20261003])
def test_malformed_date_is_unread(tmp_path, bad):
    s = FileEvidenceStore(tmp_path)
    assert put(s, dict(GOOD, date=bad))["status"] == "unread"
    assert match_pending(s, "firm", "larkhall", [LD])["missing"] == [LD]


def test_competing_payments_use_the_matcher_pairs_and_none_vanish(tmp_path):
    s = FileEvidenceStore(tmp_path)
    put(s, dict(GOOD, date="2026-10-01"), data=b"a")
    put(s, dict(GOOD, date="2026-10-06"), data=b"b")
    out = match_pending(s, "firm", "larkhall", [ld("2026-10-04"), ld("2026-10-07")])
    pairs = [(p["line"]["date"][-2:], p["document"]["date"][-2:]) for p in out["proposals"]]
    assert out["missing"] == [] and pairs == [("04", "01"), ("07", "06")]


def test_approved_receipt_never_covers_a_second_payment_and_approve_is_idempotent(tmp_path):
    s = FileEvidenceStore(tmp_path)
    put(s, GOOD)
    first = match_pending(s, "firm", "larkhall", [ld("2026-10-03")])["proposals"][0]
    a = approve(s, "firm", "larkhall", first["match_id"], "Fiona")
    assert approve(s, "firm", "larkhall", first["match_id"], "Fiona") == a
    assert len(s.rows("firm", "larkhall", "decision")) == 1
    out = match_pending(s, "firm", "larkhall", [ld("2026-10-03"), ld("2026-10-05")])
    assert out["proposals"] == [] and out["missing"] == [ld("2026-10-05")]


FAILED = {"ok": False, "replayed": False, "supplier": None, "pence": None, "date": None}


def test_failed_then_good_read_upgrades_to_one_matching_document(tmp_path):
    s = FileEvidenceStore(tmp_path)
    first = put(s, FAILED)
    assert first["status"] == "unread"
    again = put(s, GOOD, channel="email")
    assert again["file_id"] == first["file_id"] and again["status"] == "read"
    put(s, GOOD)
    assert len(s.rows("firm", "larkhall", "document")) == 1
    assert [r.fields["status"] for r in s.rows("firm", "larkhall", "file")] == ["superseded"]
    assert s.open_file("firm", "larkhall", first["file_id"]) == b"photo-1"
    out = match_pending(s, "firm", "larkhall", [LD])
    assert len(out["proposals"]) == 1 and out["missing"] == []


def test_good_then_good_is_one_document(tmp_path):
    s = FileEvidenceStore(tmp_path)
    put(s, GOOD)
    put(s, GOOD)
    assert len(s.rows("firm", "larkhall", "document")) == 1 and s.rows("firm", "larkhall", "file") == []


def test_failed_then_replayed_stays_unread(tmp_path):
    s = FileEvidenceStore(tmp_path)
    put(s, FAILED)
    assert put(s, dict(GOOD, replayed=True))["status"] == "unread"
    assert s.rows("firm", "larkhall", "document") == []
    assert match_pending(s, "firm", "larkhall", [LD])["missing"] == [LD]



def test_recorded_replay_is_current_and_proposes_the_two_whatsapp_receipts():
    data = build_replay()
    assert json.loads(REPLAY.read_text("utf-8")) == data and 8400 in [m["pence"] for m in data["missing"]]
    assert [(p["line"]["pence"], p["document"]["file"][-23:], p["confidence"]) for p in data["proposals"]] == [
        (6840, "2026-12-02-07-42-10.jpg", "medium"), (12600, "2026-12-02-07-42-35.jpg", "medium")]
