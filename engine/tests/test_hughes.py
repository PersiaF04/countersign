import json

from engine.paths import PACK
from engine.clients.hughes import OUT, build


def test_hughes_known_answers():
    d = build()
    figs = {f["id"]: f for f in d["figures"]}
    assert figs["cis.over_deducted"]["pence"] == 57_800  # 10% of 1,500 + 1,420 + 1,480 + 1,380
    assert figs["cis.taken_30"]["pence"] == 173_400 and figs["cis.due_20"]["pence"] == 115_600
    assert figs["income.thameside_only"]["pence"] == 534_600
    assert [(r["invoice"], r["labour"], r["rate"], r["over"]) for r in d["cis"]] == [
        ("HB-0425", 150_000, 0.3, 15_000), ("HB-0430", 142_000, 0.3, 14_200),
        ("HB-0435", 148_000, 0.3, 14_800), ("HB-0440", 138_000, 0.3, 13_800)]
    assert d["verdict"]["headline"] == "Ask Brixmoor to refund £578 and fix the verification number"
    assert "V9012345099" in d["alerts"][0]["detail"] and "V9012345001" in d["alerts"][0]["action"]
    assert d["cant_tell"] and d["question_for_sam"]["text"]


def test_hughes_every_source_exists():
    d = build()
    for f in d["figures"] + [d["alerts"][0]["amount"]]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]
            assert any(k in s for k in ("row", "page", "line")), s


def test_hughes_json_is_current():
    assert json.loads(OUT.read_text(encoding="utf-8")) == json.loads(json.dumps(build(), ensure_ascii=False))
